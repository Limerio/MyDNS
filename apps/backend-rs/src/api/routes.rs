use std::{collections::HashMap, fmt::Write};

use axum::{
    Json,
    body::Bytes,
    extract::{Path, Query, State},
    http::{StatusCode, header},
    response::IntoResponse,
};
use serde_json::{Value, json};
use tracing::warn;

use super::{
    ApiError, ApiResult, ApiState,
    auth::CurrentUser,
    reply,
    validate::{Fields, boolean, integer, one_of, text, texts, url},
};
use crate::{
    blocklists::SyncError,
    filter::RuleSet,
    live::LiveEvent,
    model::{
        BlockResponse, BlocklistFormat, BlocklistSourcePatch, DevicePatch, LogFilter,
        NewBlocklistSource, NewRule, PatternType, QueryAction, QueryLog, RulePatch, RuleType,
        SettingsPatch, SyncSchedule, Timestamp,
    },
    password,
};

const ANY: i64 = i64::MAX;
const DEFAULT_TOP: i64 = 20;
const DEFAULT_PAGE_SIZE: i64 = 50;
const MAX_PAGE_SIZE: i64 = 500;
const EXPORT_LIMIT: i64 = 10_000;

type Params = Query<HashMap<String, String>>;
type Created = Result<(StatusCode, Json<Value>), ApiError>;

fn json_body(body: &Bytes) -> Result<Value, ApiError> {
    serde_json::from_slice(body).map_err(|_| ApiError::BadRequest("JSON invalide"))
}

fn last_day() -> std::ops::Range<Timestamp> {
    Timestamp::now().minus_millis(Timestamp::DAY_MS).onwards()
}

fn percentage(part: f64, total: f64) -> i64 {
    if total == 0.0 {
        0
    } else {
        (part / total * 100.0).round() as i64
    }
}

pub async fn login(State(state): State<ApiState>, body: Bytes) -> ApiResult {
    let body = json_body(&body)?;
    let field = |name| {
        body.get(name)
            .and_then(Value::as_str)
            .filter(|text| !text.is_empty())
            .ok_or(ApiError::BadRequest("Données invalides"))
    };
    let (username, given) = (field("username")?, field("password")?);
    let denied = ApiError::Unauthorized("Identifiants incorrects");
    let Some(user) = state.storage.user(username).await? else {
        return Err(denied);
    };
    if !password::verify(given.into(), user.password_hash.clone()).await? {
        return Err(denied);
    }
    reply(json!({ "token": state.tokens.issue(&user.username)?, "user": user }))
}

pub async fn me(CurrentUser(username): CurrentUser, State(state): State<ApiState>) -> ApiResult {
    let user = state.storage.user(&username).await?;
    reply(user.ok_or(ApiError::NotFound("Utilisateur introuvable"))?)
}

pub async fn change_password(
    CurrentUser(username): CurrentUser,
    State(state): State<ApiState>,
    body: Bytes,
) -> ApiResult {
    let body = json_body(&body)?;
    let mut fields = Fields::new(&body)?;
    let current = fields.required("currentPassword", text(1, usize::MAX));
    let new = fields.required("newPassword", text(8, usize::MAX));
    let (current, new) = fields.finish(current.zip(new))?;
    let wrong = ApiError::BadRequest("Mot de passe actuel incorrect");
    let Some(user) = state.storage.user(&username).await? else {
        return Err(wrong);
    };
    if !password::verify(current, user.password_hash).await? {
        return Err(wrong);
    }
    let hash = password::hash(new).await?;
    state.storage.update_user_password(&username, &hash).await?;
    reply(json!({ "ok": true }))
}

pub async fn overview(_: CurrentUser, State(state): State<ApiState>) -> ApiResult {
    let totals = state.storage.log_totals(last_day()).await?;
    let hits = state.engine.cache_hits() as f64;
    let lookups = hits + state.engine.cache_misses() as f64;
    reply(json!({
        "totalQueries24h": totals.total,
        "blockedQueries24h": totals.blocked,
        "blockedPercent": percentage(totals.blocked as f64, totals.total as f64),
        "activeClients24h": totals.clients,
        "cacheHitRate": percentage(hits, lookups),
        "blocklistEntries": state.filter.blocklist_len(),
        "uptime": state.started.elapsed().as_secs(),
    }))
}

pub async fn timeline(
    _: CurrentUser,
    State(state): State<ApiState>,
    Query(params): Params,
) -> ApiResult {
    let days = match params.get("period").map(String::as_str) {
        Some("7d") => 7,
        _ => 1,
    };
    let since = Timestamp::now().minus_millis(days * Timestamp::DAY_MS);
    reply(state.storage.timeline(since).await?)
}

fn top_limit(params: &HashMap<String, String>) -> i64 {
    params
        .get("limit")
        .and_then(|limit| limit.parse().ok())
        .unwrap_or(DEFAULT_TOP)
        .clamp(1, MAX_PAGE_SIZE)
}

pub async fn top_domains(
    _: CurrentUser,
    State(state): State<ApiState>,
    Query(params): Params,
) -> ApiResult {
    let limit = top_limit(&params);
    reply(state.storage.top_domains(last_day(), None, limit).await?)
}

pub async fn top_blocked(
    _: CurrentUser,
    State(state): State<ApiState>,
    Query(params): Params,
) -> ApiResult {
    let action = Some(QueryAction::Blocked);
    let limit = top_limit(&params);
    reply(state.storage.top_domains(last_day(), action, limit).await?)
}

pub async fn top_clients(
    _: CurrentUser,
    State(state): State<ApiState>,
    Query(params): Params,
) -> ApiResult {
    let limit = top_limit(&params);
    let clients = state.storage.top_clients(last_day(), limit).await?;
    let aliases: HashMap<_, _> = state
        .storage
        .devices()
        .await?
        .into_iter()
        .map(|device| (device.ip, device.alias))
        .collect();
    let clients: Vec<_> = clients
        .iter()
        .map(|client| {
            let alias = aliases.get(&client.ip);
            json!({ "ip": client.ip, "count": client.count, "alias": alias })
        })
        .collect();
    reply(clients)
}

struct Page {
    page: i64,
    limit: i64,
}

fn page(params: &HashMap<String, String>) -> Option<Page> {
    let number = |name: &str, default| match params.get(name) {
        Some(value) => value.trim().parse::<i64>().ok(),
        None => Some(default),
    };
    let page = number("page", 1).filter(|page| *page >= 1)?;
    let limit =
        number("limit", DEFAULT_PAGE_SIZE).filter(|limit| (1..=MAX_PAGE_SIZE).contains(limit))?;
    Some(Page { page, limit })
}

fn log_filter(params: &HashMap<String, String>) -> Option<LogFilter> {
    let given = |name: &str| params.get(name).filter(|value| !value.is_empty());
    let domain = given("domain").cloned();
    if let Some(domain) = &domain {
        regex::Regex::new(domain).ok()?;
    }
    Some(LogFilter {
        action: params
            .get("action")
            .map(|value| value.parse())
            .transpose()
            .ok()?,
        domain,
        client_ip: given("clientIp").cloned(),
        from: params
            .get("from")
            .map(|value| value.parse())
            .transpose()
            .ok()?,
        to: params
            .get("to")
            .map(|value| value.parse())
            .transpose()
            .ok()?,
    })
}

async fn log_page(state: &ApiState, filter: &LogFilter, Page { page, limit }: Page) -> ApiResult {
    let logs = state.storage.query_logs(filter, page, limit).await?;
    reply(json!({
        "items": logs.items,
        "total": logs.total,
        "page": page,
        "limit": limit,
        "totalPages": logs.total.unsigned_abs().div_ceil(limit.unsigned_abs()),
    }))
}

const INVALID_FILTERS: ApiError = ApiError::BadRequest("Filtres invalides");

pub async fn queries(
    _: CurrentUser,
    State(state): State<ApiState>,
    Query(params): Params,
) -> ApiResult {
    let filter = log_filter(&params).ok_or(INVALID_FILTERS)?;
    let page = page(&params).ok_or(INVALID_FILTERS)?;
    log_page(&state, &filter, page).await
}

pub async fn delete_queries(_: CurrentUser, State(state): State<ApiState>) -> ApiResult {
    reply(json!({ "deleted": state.storage.delete_query_logs().await? }))
}

pub async fn export_queries(
    _: CurrentUser,
    State(state): State<ApiState>,
    Query(params): Params,
) -> Result<impl IntoResponse, ApiError> {
    let filter = log_filter(&params).ok_or(INVALID_FILTERS)?;
    let logs = state
        .storage
        .export_query_logs(&filter, EXPORT_LIMIT)
        .await?;
    let headers = [
        (header::CONTENT_TYPE, "text/csv; charset=utf-8"),
        (
            header::CONTENT_DISPOSITION,
            "attachment; filename=\"mydns-queries.csv\"",
        ),
    ];
    Ok((headers, csv(&logs)))
}

fn csv(logs: &[QueryLog]) -> String {
    let mut csv =
        String::from("timestamp,clientIp,domain,action,blockReason,responseTimeMs,upstream");
    for log in logs {
        let _ = write!(
            csv,
            "\n{},{},{},{},{},{},{}",
            log.timestamp,
            log.client_ip,
            csv_field(&log.domain),
            log.action.as_str(),
            csv_field(log.block_reason.as_deref().unwrap_or_default()),
            log.response_time_ms,
            csv_field(log.upstream.as_deref().unwrap_or_default()),
        );
    }
    csv
}

fn csv_field(value: &str) -> String {
    if value.contains([',', '"', '\n']) {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.into()
    }
}

pub async fn sources(_: CurrentUser, State(state): State<ApiState>) -> ApiResult {
    reply(state.storage.blocklist_sources().await?)
}

pub async fn create_source(_: CurrentUser, State(state): State<ApiState>, body: Bytes) -> Created {
    let body = json_body(&body)?;
    let mut fields = Fields::new(&body)?;
    let name = fields.required("name", text(1, 100));
    let url = fields.required("url", url);
    let enabled = fields.optional("enabled", boolean).unwrap_or(true);
    let format = fields
        .optional("format", one_of(BlocklistFormat::VALUES))
        .unwrap_or(BlocklistFormat::Domains);
    let schedule = fields
        .optional("schedule", one_of(SyncSchedule::VALUES))
        .unwrap_or(SyncSchedule::Daily);
    let (name, url) = fields.finish(name.zip(url))?;
    let source = NewBlocklistSource {
        name,
        url,
        enabled,
        format,
        schedule,
    };
    let source = state.storage.create_blocklist_source(source).await?;
    Ok((StatusCode::CREATED, reply(source)?))
}

pub async fn update_source(
    _: CurrentUser,
    State(state): State<ApiState>,
    Path(id): Path<String>,
    body: Bytes,
) -> ApiResult {
    let body = json_body(&body)?;
    let mut fields = Fields::new(&body)?;
    let patch = BlocklistSourcePatch {
        name: fields.optional("name", text(1, 100)),
        url: fields.optional("url", url),
        enabled: fields.optional("enabled", boolean),
        format: fields.optional("format", one_of(BlocklistFormat::VALUES)),
        schedule: fields.optional("schedule", one_of(SyncSchedule::VALUES)),
        ..BlocklistSourcePatch::default()
    };
    let patch = fields.finish(Some(patch))?;
    let toggled = patch.enabled.is_some();
    let source = state.storage.update_blocklist_source(&id, patch).await?;
    let source = source.ok_or(ApiError::NotFound("Source introuvable"))?;
    if toggled {
        state.blocklists.rebuild().await?;
    }
    reply(source)
}

pub async fn delete_source(
    _: CurrentUser,
    State(state): State<ApiState>,
    Path(id): Path<String>,
) -> ApiResult {
    if !state.storage.delete_blocklist_source(&id).await? {
        return Err(ApiError::NotFound("Source introuvable"));
    }
    state.blocklists.remove(&id).await?;
    reply(json!({ "ok": true }))
}

async fn detached(
    sync: impl Future<Output = Result<usize, SyncError>> + Send + 'static,
) -> Result<usize, ApiError> {
    let result = tokio::spawn(sync).await.map_err(ApiError::internal)?;
    Ok(result?)
}

pub async fn sync_source(
    _: CurrentUser,
    State(state): State<ApiState>,
    Path(id): Path<String>,
) -> ApiResult {
    let blocklists = state.blocklists.clone();
    detached(async move { blocklists.sync_one(&id).await }).await?;
    reply(state.blocklists.status())
}

pub async fn sync_all(_: CurrentUser, State(state): State<ApiState>) -> ApiResult {
    let blocklists = state.blocklists.clone();
    detached(async move { blocklists.sync_all().await }).await?;
    reply(state.blocklists.status())
}

pub async fn blocklist_status(_: CurrentUser, State(state): State<ApiState>) -> ApiResult {
    reply(state.blocklists.status())
}

pub async fn rules(
    _: CurrentUser,
    State(state): State<ApiState>,
    Query(params): Params,
) -> ApiResult {
    let kind = params
        .get("type")
        .filter(|kind| !kind.is_empty())
        .map(|kind| kind.parse::<RuleType>())
        .transpose();
    match kind {
        Ok(kind) => reply(state.storage.rules(kind).await?),
        Err(_) => reply(json!([])),
    }
}

async fn reload_rules(state: &ApiState) -> Result<(), ApiError> {
    let rules = state.storage.rules(None).await?;
    state.filter.set_rules(RuleSet::new(&rules));
    state.live.publish(&LiveEvent::RulesUpdated);
    Ok(())
}

pub async fn create_rule(_: CurrentUser, State(state): State<ApiState>, body: Bytes) -> Created {
    let body = json_body(&body)?;
    let mut fields = Fields::new(&body)?;
    let kind = fields.required("type", one_of(RuleType::VALUES));
    let pattern = fields.required("pattern", text(1, 253));
    let pattern_type = fields
        .optional("patternType", one_of(PatternType::VALUES))
        .unwrap_or(PatternType::Exact);
    let comment = fields.nullable("comment", text(0, 500)).flatten();
    let enabled = fields.optional("enabled", boolean).unwrap_or(true);
    let priority = fields.optional("priority", integer(-ANY, ANY)).unwrap_or(0);
    let (kind, pattern) = fields.finish(kind.zip(pattern))?;
    let rule = NewRule {
        kind,
        pattern,
        pattern_type,
        comment,
        enabled,
        priority,
    };
    let rule = state.storage.create_rule(rule).await?;
    reload_rules(&state).await?;
    Ok((StatusCode::CREATED, reply(rule)?))
}

pub async fn update_rule(
    _: CurrentUser,
    State(state): State<ApiState>,
    Path(id): Path<String>,
    body: Bytes,
) -> ApiResult {
    let body = json_body(&body)?;
    let mut fields = Fields::new(&body)?;
    let patch = RulePatch {
        kind: fields.optional("type", one_of(RuleType::VALUES)),
        pattern: fields.optional("pattern", text(1, 253)),
        pattern_type: fields.optional("patternType", one_of(PatternType::VALUES)),
        comment: fields.nullable("comment", text(0, 500)),
        enabled: fields.optional("enabled", boolean),
        priority: fields.optional("priority", integer(-ANY, ANY)),
    };
    let patch = fields.finish(Some(patch))?;
    let rule = state.storage.update_rule(&id, patch).await?;
    let rule = rule.ok_or(ApiError::NotFound("Règle introuvable"))?;
    reload_rules(&state).await?;
    reply(rule)
}

pub async fn delete_rule(
    _: CurrentUser,
    State(state): State<ApiState>,
    Path(id): Path<String>,
) -> ApiResult {
    if !state.storage.delete_rule(&id).await? {
        return Err(ApiError::NotFound("Règle introuvable"));
    }
    reload_rules(&state).await?;
    reply(json!({ "ok": true }))
}

const UNKNOWN_DEVICE: ApiError = ApiError::NotFound("Appareil introuvable");

pub async fn devices(_: CurrentUser, State(state): State<ApiState>) -> ApiResult {
    reply(state.storage.devices().await?)
}

pub async fn device(
    _: CurrentUser,
    State(state): State<ApiState>,
    Path(id): Path<String>,
) -> ApiResult {
    reply(state.storage.device(&id).await?.ok_or(UNKNOWN_DEVICE)?)
}

pub async fn update_device(
    _: CurrentUser,
    State(state): State<ApiState>,
    Path(id): Path<String>,
    body: Bytes,
) -> ApiResult {
    let body = json_body(&body)?;
    let mut fields = Fields::new(&body)?;
    let patch = DevicePatch {
        alias: fields.nullable("alias", text(0, 100)),
        tags: fields.optional("tags", texts(0, 50)),
    };
    let patch = fields.finish(Some(patch))?;
    let device = state.storage.update_device(&id, patch).await?;
    reply(device.ok_or(UNKNOWN_DEVICE)?)
}

pub async fn device_queries(
    _: CurrentUser,
    State(state): State<ApiState>,
    Path(id): Path<String>,
    Query(params): Params,
) -> ApiResult {
    let device = state.storage.device(&id).await?.ok_or(UNKNOWN_DEVICE)?;
    let page = page(&params).ok_or(INVALID_FILTERS)?;
    let filter = LogFilter {
        client_ip: Some(device.ip),
        ..LogFilter::default()
    };
    log_page(&state, &filter, page).await
}

pub async fn settings(_: CurrentUser, State(state): State<ApiState>) -> ApiResult {
    reply(state.storage.settings().await?)
}

pub async fn update_settings(
    _: CurrentUser,
    State(state): State<ApiState>,
    body: Bytes,
) -> ApiResult {
    let body = json_body(&body)?;
    let mut fields = Fields::new(&body)?;
    let patch = SettingsPatch {
        upstreams: fields.optional("upstreams", texts(1, usize::MAX)),
        block_response: fields.optional("blockResponse", one_of(BlockResponse::VALUES)),
        cache_max_entries: fields.optional("cacheMaxEntries", integer(100, 100_000)),
        cache_min_ttl: fields.optional("cacheMinTtl", integer(0, ANY)),
        cache_max_ttl: fields.optional("cacheMaxTtl", integer(60, ANY)),
        log_retention_days: fields.optional("logRetentionDays", integer(1, 365)),
        log_blocked_only: fields.optional("logBlockedOnly", boolean),
        rate_limit_per_ip: fields.optional("rateLimitPerIp", integer(10, 1000)),
    };
    let patch = fields.finish(Some(patch))?;
    let retention = patch.log_retention_days;
    let settings = state.storage.update_settings(patch).await?;
    state.engine.apply_settings(settings.clone());
    if let Some(days) = retention {
        let storage = state.storage.clone();
        tokio::spawn(async move {
            if let Err(err) = storage.prune_query_logs(days).await {
                warn!(%err, "cannot apply the new log retention");
            }
        });
    }
    reply(settings)
}

pub async fn system_info(_: CurrentUser, State(state): State<ApiState>) -> ApiResult {
    let memory = memory_stats::memory_stats().map_or(0, |stats| stats.physical_mem);
    let engine = &state.engine;
    reply(json!({
        "version": env!("CARGO_PKG_VERSION"),
        "uptime": state.started.elapsed().as_secs(),
        "memoryUsage": { "rss": memory, "heapUsed": memory, "heapTotal": memory },
        "cache": {
            "size": engine.cache_len(),
            "maxEntries": engine.settings().cache_max_entries,
            "hits": engine.cache_hits(),
            "misses": engine.cache_misses(),
        },
        "blocklist": {
            "entries": state.filter.blocklist_len(),
            "lastSync": state.blocklists.status().last_sync_at,
        },
        "dns": {
            "port": state.dns_port,
            "queriesTotal": engine.queries(),
            "queriesBlocked": engine.blocked(),
        },
    }))
}

pub async fn flush_cache(_: CurrentUser, State(state): State<ApiState>) -> ApiResult {
    state.engine.flush_cache();
    reply(json!({ "ok": true }))
}
