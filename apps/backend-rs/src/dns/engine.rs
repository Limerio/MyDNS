use std::{
    net::IpAddr,
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering::Relaxed},
    },
};

use arc_swap::ArcSwap;
use tokio::{
    sync::{OwnedSemaphorePermit, Semaphore, mpsc},
    time::{Duration, Instant},
};

use super::{
    cache::{Cache, Lookup},
    upstream::Resolver,
    wire::{self, Invalid, PacketBuf, Query},
};
use crate::{
    limiter::RateLimiter,
    model::{NewQueryLog, QueryAction, Settings, Timestamp},
};

const RATE_PERIOD: Duration = Duration::from_secs(1);
const MAX_TRACKED_CLIENTS: usize = 4096;
const MAX_FORWARDED: usize = 4096;
const MAX_REFRESHES: usize = 16;

pub type Filter = dyn Fn(&str) -> Option<&'static str> + Send + Sync;

#[derive(Debug, Clone, PartialEq)]
pub struct QueryEvent {
    pub timestamp: Timestamp,
    pub client: IpAddr,
    pub domain: String,
    pub qtype: u16,
    pub action: QueryAction,
    pub block_reason: Option<&'static str>,
    pub response_time: Duration,
    pub upstream: Option<Arc<str>>,
}

impl QueryEvent {
    pub fn response_time_ms(&self) -> i64 {
        (self.response_time.as_secs_f64() * 1000.0).round() as i64
    }
}

impl From<QueryEvent> for NewQueryLog {
    fn from(event: QueryEvent) -> Self {
        Self {
            timestamp: event.timestamp,
            client_ip: event.client.to_string(),
            response_time_ms: event.response_time_ms(),
            domain: event.domain,
            qtype: event.qtype,
            action: event.action,
            block_reason: event.block_reason,
            upstream: event.upstream.map(|upstream| upstream.to_string()),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Transport {
    Udp,
    Tcp,
}

#[expect(
    clippy::large_enum_variant,
    reason = "a box would cost every forwarded query an allocation"
)]
pub enum Answer {
    Ready,
    Silence,
    Forward(Forward),
}

pub struct Forward {
    packet: PacketBuf,
    domain: String,
    client: IpAddr,
    transport: Transport,
    started: Instant,
    _permit: OwnedSemaphorePermit,
}

pub struct Engine {
    settings: ArcSwap<Settings>,
    resolver: ArcSwap<Resolver>,
    cache: Arc<Cache>,
    refreshes: Arc<Semaphore>,
    limiter: RateLimiter,
    filter: Box<Filter>,
    events: mpsc::Sender<QueryEvent>,
    forwards: Arc<Semaphore>,
    queries: AtomicU64,
    blocked: AtomicU64,
    dropped_events: AtomicU64,
}

impl Engine {
    pub fn new(settings: Settings, filter: Box<Filter>, events: mpsc::Sender<QueryEvent>) -> Self {
        Self {
            resolver: ArcSwap::from_pointee(Resolver::new(&settings.upstreams)),
            cache: Arc::new(Cache::new(&settings)),
            refreshes: Arc::new(Semaphore::new(MAX_REFRESHES)),
            settings: ArcSwap::from_pointee(settings),
            limiter: RateLimiter::new(RATE_PERIOD, MAX_TRACKED_CLIENTS),
            filter,
            events,
            forwards: Arc::new(Semaphore::new(MAX_FORWARDED)),
            queries: AtomicU64::new(0),
            blocked: AtomicU64::new(0),
            dropped_events: AtomicU64::new(0),
        }
    }

    pub fn answer(
        &self,
        packet: &[u8],
        client: IpAddr,
        transport: Transport,
        out: &mut Vec<u8>,
    ) -> Answer {
        let started = Instant::now();
        let query = match Query::parse(packet) {
            Ok(query) => query,
            Err(Invalid::Ignore) => return Answer::Silence,
            Err(Invalid::Refuse) => {
                self.queries.fetch_add(1, Relaxed);
                wire::write_refused_header(packet, out);
                return Answer::Ready;
            }
        };
        self.queries.fetch_add(1, Relaxed);
        let settings = self.settings.load();
        if !self
            .limiter
            .allow(client, settings.rate_limit_per_ip as f64)
        {
            query.write_refused(out);
            return Answer::Ready;
        }

        let domain = query.domain();
        let event = |domain, action, block_reason| QueryEvent {
            timestamp: Timestamp::now(),
            client,
            domain,
            qtype: query.qtype,
            action,
            block_reason,
            response_time: started.elapsed(),
            upstream: None,
        };
        if let Some(reason) = (self.filter)(&domain) {
            self.blocked.fetch_add(1, Relaxed);
            query.write_blocked(settings.block_response, out);
            self.publish(event(domain, QueryAction::Blocked, Some(reason)));
            return Answer::Ready;
        }
        let lookup = self.cache.get(&query.cache_key(), &query, out);
        if !matches!(lookup, Lookup::Miss) {
            if let Lookup::Refresh(stored) = lookup
                && let Ok(permit) = self.refreshes.clone().try_acquire_owned()
            {
                let cache = self.cache.clone();
                let resolver = self.resolver.load_full();
                let settings = self.settings.load_full();
                let packet = packet.to_vec();
                tokio::spawn(async move {
                    let _permit = permit;
                    if let Ok(query) = Query::parse(&packet) {
                        resolver
                            .resolve(&query, |response| {
                                cache.insert(&query.cache_key(), response, &settings, Some(stored));
                            })
                            .await;
                    }
                });
            }
            if transport == Transport::Udp {
                query.fit_udp(out);
            }
            self.publish(event(domain, QueryAction::Cached, None));
            return Answer::Ready;
        }
        let Ok(permit) = self.forwards.clone().try_acquire_owned() else {
            query.write_refused(out);
            return Answer::Ready;
        };
        Answer::Forward(Forward {
            packet: packet.into(),
            domain,
            client,
            transport,
            started,
            _permit: permit,
        })
    }

    pub async fn forward(&self, forward: Forward) -> Vec<u8> {
        let mut out = Vec::new();
        let Ok(query) = Query::parse(&forward.packet) else {
            wire::write_refused_header(&forward.packet, &mut out);
            return out;
        };
        let resolver = self.resolver.load_full();
        let Some(resolved) = resolver
            .resolve(&query, |response| {
                self.cache
                    .insert(&query.cache_key(), response, &self.settings.load(), None);
            })
            .await
        else {
            query.write_refused(&mut out);
            return out;
        };
        out = resolved.response;
        if forward.transport == Transport::Udp {
            query.fit_udp(&mut out);
        }
        self.publish(QueryEvent {
            timestamp: Timestamp::now(),
            client: forward.client,
            qtype: query.qtype,
            domain: forward.domain,
            action: QueryAction::Allowed,
            block_reason: None,
            response_time: forward.started.elapsed(),
            upstream: Some(resolved.upstream),
        });
        out
    }

    fn publish(&self, event: QueryEvent) {
        if self.events.try_send(event).is_err() {
            self.dropped_events.fetch_add(1, Relaxed);
        }
    }

    pub fn apply_settings(&self, settings: Settings) {
        if settings.upstreams != self.settings.load().upstreams {
            self.resolver
                .store(Arc::new(Resolver::new(&settings.upstreams)));
        }
        self.cache.resize(&settings);
        self.settings.store(Arc::new(settings));
    }

    pub fn settings(&self) -> Arc<Settings> {
        self.settings.load_full()
    }

    pub fn evict_idle_clients(&self) {
        self.limiter.evict_idle();
    }

    pub fn flush_cache(&self) {
        self.cache.flush();
    }

    pub fn cache_len(&self) -> usize {
        self.cache.len()
    }

    pub fn cache_hits(&self) -> u64 {
        self.cache.hits()
    }

    pub fn cache_misses(&self) -> u64 {
        self.cache.misses()
    }

    pub fn queries(&self) -> u64 {
        self.queries.load(Relaxed)
    }

    pub fn blocked(&self) -> u64 {
        self.blocked.load(Relaxed)
    }

    pub fn dropped_events(&self) -> u64 {
        self.dropped_events.load(Relaxed)
    }
}
