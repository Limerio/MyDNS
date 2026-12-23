//! HTTP server: REST API, live WebSocket and the React app.
//!
//! `packages/shared` describes the contract to the frontend.

mod auth;
mod live;
mod routes;
mod validate;

use std::{
    net::{IpAddr, SocketAddr},
    path::PathBuf,
    sync::Arc,
    time::Duration,
};

use axum::{
    Json, Router,
    extract::{ConnectInfo, Request, State},
    http::{HeaderName, HeaderValue, StatusCode},
    middleware::{Next, from_fn, from_fn_with_state},
    response::{IntoResponse, Response},
    routing::{get, patch, post},
};
use serde::Serialize;
use serde_json::{Value, json};
use tokio::{sync::Semaphore, time::Instant};
use tower_http::{
    compression::{
        CompressionLayer,
        predicate::{DefaultPredicate, NotForContentType, Predicate},
    },
    services::{ServeDir, ServeFile},
};
use tracing::error;

use self::validate::FieldErrors;
use crate::{
    blocklists::{Blocklists, SyncError},
    db::{Storage, StorageError},
    dns::Engine,
    filter::Filter,
    limiter::RateLimiter,
    live::LiveBus,
    password::PasswordError,
};

pub use auth::Tokens;

/// Shorter than the 5 s timeout of the container health check.
const PING_TIMEOUT: Duration = Duration::from_secs(2);
const RATE_PERIOD: Duration = Duration::from_secs(60);
const REQUESTS_PER_PERIOD: f64 = 120.0;
const MAX_TRACKED_CLIENTS: usize = 1024;
const MAX_LIVE_CLIENTS: usize = 64;

const SECURITY_HEADERS: [(&str, &str); 6] = [
    ("x-content-type-options", "nosniff"),
    ("x-frame-options", "DENY"),
    ("referrer-policy", "strict-origin-when-cross-origin"),
    ("x-xss-protection", "1; mode=block"),
    (
        "permissions-policy",
        "camera=(), microphone=(), geolocation=()",
    ),
    (
        "content-security-policy",
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; \
         img-src 'self' data:; connect-src 'self' ws: wss:",
    ),
];

pub struct Services {
    pub storage: Arc<dyn Storage>,
    pub engine: Arc<Engine>,
    pub filter: Arc<Filter>,
    pub blocklists: Arc<Blocklists>,
    pub live: Arc<LiveBus>,
    pub tokens: Tokens,
    pub dns_port: u16,
    pub frontend_dir: PathBuf,
}

#[derive(Clone)]
struct ApiState {
    storage: Arc<dyn Storage>,
    engine: Arc<Engine>,
    filter: Arc<Filter>,
    blocklists: Arc<Blocklists>,
    live: Arc<LiveBus>,
    tokens: Arc<Tokens>,
    dns_port: u16,
    started: Instant,
    limiter: Arc<RateLimiter>,
    live_clients: Arc<Semaphore>,
}

pub fn router(services: Services) -> Router {
    let state = ApiState {
        storage: services.storage,
        engine: services.engine,
        filter: services.filter,
        blocklists: services.blocklists,
        live: services.live,
        tokens: Arc::new(services.tokens),
        dns_port: services.dns_port,
        started: Instant::now(),
        limiter: Arc::new(RateLimiter::new(RATE_PERIOD, MAX_TRACKED_CLIENTS)),
        live_clients: Arc::new(Semaphore::new(MAX_LIVE_CLIENTS)),
    };
    let index = ServeFile::new(services.frontend_dir.join("index.html"));
    let frontend = ServeDir::new(services.frontend_dir).fallback(index);
    // Browsers only accept brotli over HTTPS, and MyDNS is mostly opened over plain HTTP.
    // Font files are compressed already.
    let gzip = CompressionLayer::new()
        .compress_when(DefaultPredicate::new().and(NotForContentType::const_new("font/")));
    Router::new()
        .route("/health", get(health))
        .route("/ws/live", get(live::live))
        .nest("/api", api(&state))
        .fallback_service(frontend)
        .layer(gzip)
        .layer(from_fn(security_headers))
        .with_state(state)
}

fn api(state: &ApiState) -> Router<ApiState> {
    let v1 = Router::new()
        .route("/auth/login", post(routes::login))
        .route("/auth/me", get(routes::me))
        .route("/stats/overview", get(routes::overview))
        .route("/stats/timeline", get(routes::timeline))
        .route("/stats/top/domains", get(routes::top_domains))
        .route("/stats/top/blocked", get(routes::top_blocked))
        .route("/stats/top/clients", get(routes::top_clients))
        .route(
            "/queries",
            get(routes::queries).delete(routes::delete_queries),
        )
        .route("/queries/export", get(routes::export_queries))
        .route(
            "/blocklists/sources",
            get(routes::sources).post(routes::create_source),
        )
        .route(
            "/blocklists/sources/{id}",
            patch(routes::update_source).delete(routes::delete_source),
        )
        .route("/blocklists/sources/{id}/sync", post(routes::sync_source))
        .route("/blocklists/sync-all", post(routes::sync_all))
        .route("/blocklists/status", get(routes::blocklist_status))
        .route("/rules", get(routes::rules).post(routes::create_rule))
        .route(
            "/rules/{id}",
            patch(routes::update_rule).delete(routes::delete_rule),
        )
        .route("/devices", get(routes::devices))
        .route(
            "/devices/{id}",
            get(routes::device).patch(routes::update_device),
        )
        .route("/devices/{id}/queries", get(routes::device_queries))
        .route(
            "/settings",
            get(routes::settings).patch(routes::update_settings),
        )
        .route("/settings/password", post(routes::change_password))
        .route("/system/info", get(routes::system_info))
        .route("/system/cache/flush", post(routes::flush_cache));
    Router::new()
        .nest("/v1", v1)
        .fallback(async || ApiError::NotFound("Route introuvable"))
        .layer(from_fn_with_state(state.clone(), limit_requests))
}

#[derive(Debug)]
enum ApiError {
    BadRequest(&'static str),
    Invalid(FieldErrors),
    Unauthorized(&'static str),
    NotFound(&'static str),
    Conflict(&'static str),
    TooManyRequests,
    Unavailable(&'static str),
    Internal,
}

impl ApiError {
    fn internal(err: impl std::fmt::Display) -> Self {
        error!(%err, "request failed");
        Self::Internal
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, error) = match self {
            Self::BadRequest(message) => (StatusCode::BAD_REQUEST, json!(message)),
            Self::Invalid(errors) => (StatusCode::BAD_REQUEST, json!(errors)),
            Self::Unauthorized(message) => (StatusCode::UNAUTHORIZED, json!(message)),
            Self::NotFound(message) => (StatusCode::NOT_FOUND, json!(message)),
            Self::Conflict(message) => (StatusCode::CONFLICT, json!(message)),
            Self::TooManyRequests => (StatusCode::TOO_MANY_REQUESTS, json!("Trop de requêtes")),
            Self::Unavailable(message) => (StatusCode::SERVICE_UNAVAILABLE, json!(message)),
            Self::Internal => (StatusCode::INTERNAL_SERVER_ERROR, json!("Erreur interne")),
        };
        (status, Json(json!({ "error": error }))).into_response()
    }
}

impl From<StorageError> for ApiError {
    fn from(err: StorageError) -> Self {
        Self::internal(err)
    }
}

impl From<PasswordError> for ApiError {
    fn from(err: PasswordError) -> Self {
        Self::internal(err)
    }
}

impl From<FieldErrors> for ApiError {
    fn from(errors: FieldErrors) -> Self {
        Self::Invalid(errors)
    }
}

impl From<SyncError> for ApiError {
    fn from(err: SyncError) -> Self {
        match err {
            SyncError::AlreadyRunning => Self::Conflict("Synchronisation déjà en cours"),
            SyncError::UnknownSource => Self::NotFound("Source introuvable"),
            err => Self::internal(err),
        }
    }
}

type ApiResult = Result<Json<Value>, ApiError>;

fn reply(value: impl Serialize) -> ApiResult {
    serde_json::to_value(value)
        .map(Json)
        .map_err(ApiError::internal)
}

async fn security_headers(request: Request, next: Next) -> Response {
    let mut response = next.run(request).await;
    for (name, value) in SECURITY_HEADERS {
        response.headers_mut().insert(
            HeaderName::from_static(name),
            HeaderValue::from_static(value),
        );
    }
    response
}

fn client_ip(request: &Request) -> Option<IpAddr> {
    let header = |name| request.headers().get(name)?.to_str().ok();
    let forwarded = header("x-forwarded-for")
        .and_then(|value| value.split(',').next())
        .or_else(|| header("x-real-ip"))
        .and_then(|ip| ip.trim().parse().ok());
    let peer = request.extensions().get::<ConnectInfo<SocketAddr>>();
    forwarded.or_else(|| Some(peer?.ip()))
}

async fn limit_requests(
    State(state): State<ApiState>,
    request: Request,
    next: Next,
) -> Result<Response, ApiError> {
    if let Some(client) = client_ip(&request)
        && !state.limiter.allow(client, REQUESTS_PER_PERIOD)
    {
        return Err(ApiError::TooManyRequests);
    }
    Ok(next.run(request).await)
}

#[derive(Serialize)]
struct Health {
    status: &'static str,
    dns: bool,
    /// Whether the database answers. The Node backend named the field after its
    /// only database, and the response shape is part of the API contract.
    mongo: bool,
}

async fn health(State(state): State<ApiState>) -> (StatusCode, Json<Health>) {
    let mongo = answers(state.storage.ping()).await;
    let (code, status) = if mongo {
        (StatusCode::OK, "ok")
    } else {
        (StatusCode::SERVICE_UNAVAILABLE, "degraded")
    };
    let health = Health {
        status,
        dns: true,
        mongo,
    };
    (code, Json(health))
}

async fn answers<E>(ping: impl Future<Output = Result<(), E>>) -> bool {
    matches!(tokio::time::timeout(PING_TIMEOUT, ping).await, Ok(Ok(())))
}

#[cfg(test)]
mod tests {
    use super::answers;

    #[tokio::test(start_paused = true)]
    async fn a_database_that_fails_or_hangs_does_not_answer() {
        assert!(answers(std::future::ready(Ok::<(), ()>(()))).await);
        assert!(!answers(std::future::ready(Err(()))).await);
        assert!(!answers(std::future::pending::<Result<(), ()>>()).await);
    }
}
