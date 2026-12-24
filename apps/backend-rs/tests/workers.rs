use std::{net::IpAddr, sync::Arc, time::Duration};

use mydns::{
    config::DatabaseConfig,
    db::{self, Storage},
    dns::QueryEvent,
    live::{LiveBus, LiveEvent},
    model::{LogFilter, LogOrder, NewQueryLog, QueryAction, Settings, Timestamp},
    workers::{EVENT_QUEUE, Recorder, roll_up},
};
use serde_json::{Value, json};
use tempfile::TempDir;
use tokio::{
    sync::{mpsc, oneshot},
    task::JoinHandle,
    time::Instant,
};

async fn storage() -> (TempDir, Arc<dyn Storage>) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("mydns.db");
    let storage = db::connect(&DatabaseConfig::Sqlite { path }).await.unwrap();
    (dir, storage)
}

fn event(client: &str, domain: &str, action: QueryAction) -> QueryEvent {
    QueryEvent {
        timestamp: Timestamp::now(),
        client: client.parse::<IpAddr>().unwrap(),
        domain: domain.into(),
        qtype: 28,
        action,
        block_reason: (action == QueryAction::Blocked).then_some("custom_rule"),
        response_time: Duration::from_micros(1600),
        upstream: (action == QueryAction::Allowed).then(|| "1.1.1.1".into()),
    }
}

struct Running {
    events: mpsc::Sender<QueryEvent>,
    stop: oneshot::Sender<()>,
    task: JoinHandle<()>,
}

impl Running {
    fn start(storage: &Arc<dyn Storage>, live: Arc<LiveBus>, blocked_only: bool) -> Self {
        let settings = Arc::new(Settings {
            log_blocked_only: blocked_only,
            ..Settings::defaults(Timestamp::now())
        });
        let recorder = Recorder::new(storage.clone(), live, Box::new(move || settings.clone()));
        let (events, receiver) = mpsc::channel(EVENT_QUEUE);
        let (stop, stopped) = oneshot::channel::<()>();
        let task = tokio::spawn(recorder.run(receiver, async {
            let _ = stopped.await;
        }));
        Self { events, stop, task }
    }

    async fn stop(self) {
        self.stop.send(()).unwrap();
        self.task.await.unwrap();
    }
}

async fn logged(storage: &Arc<dyn Storage>) -> i64 {
    let page = storage
        .query_logs(&LogFilter::default(), LogOrder::NEWEST_FIRST, 1, 1)
        .await;
    page.unwrap().total
}

async fn wait_until(mut done: impl AsyncFnMut() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(10);
    while !done().await {
        assert!(Instant::now() < deadline, "timed out");
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

#[tokio::test]
async fn queries_and_devices_are_written_in_the_background() {
    let (_dir, storage) = storage().await;
    let running = Running::start(&storage, Arc::default(), false);
    for (client, domain, action) in [
        ("10.0.0.1", "ads.example", QueryAction::Blocked),
        ("10.0.0.1", "www.example", QueryAction::Allowed),
        ("10.0.0.2", "www.example", QueryAction::Cached),
    ] {
        running
            .events
            .send(event(client, domain, action))
            .await
            .unwrap();
    }

    wait_until(async || storage.devices().await.unwrap().len() == 2).await;
    let page = storage
        .query_logs(&LogFilter::default(), LogOrder::NEWEST_FIRST, 1, 10)
        .await
        .unwrap();
    assert_eq!(page.total, 3);
    let blocked = page
        .items
        .iter()
        .find(|log| log.action == QueryAction::Blocked)
        .unwrap();
    assert_eq!(blocked.domain, "ads.example");
    assert_eq!(blocked.qtype, 28);
    assert_eq!(blocked.response_time_ms, 2);
    assert_eq!(blocked.block_reason.as_deref(), Some("custom_rule"));
    let mut devices = storage.devices().await.unwrap();
    devices.sort_by(|a, b| a.ip.cmp(&b.ip));
    assert_eq!((devices[0].query_count, devices[0].blocked_count), (2, 1));
    assert_eq!((devices[1].query_count, devices[1].blocked_count), (1, 0));
}

#[tokio::test]
async fn shutdown_writes_everything_already_queued() {
    let (_dir, storage) = storage().await;
    let running = Running::start(&storage, Arc::default(), false);
    for number in 0..3000 {
        let domain = format!("h{number}.example");
        running
            .events
            .send(event("10.0.0.1", &domain, QueryAction::Allowed))
            .await
            .unwrap();
    }
    running.stop().await;
    assert_eq!(logged(&storage).await, 3000);
    assert_eq!(storage.devices().await.unwrap()[0].query_count, 3000);
}

#[tokio::test]
async fn blocked_only_skips_other_logs_but_still_counts_devices() {
    let (_dir, storage) = storage().await;
    let running = Running::start(&storage, Arc::default(), true);
    for action in [
        QueryAction::Allowed,
        QueryAction::Cached,
        QueryAction::Blocked,
    ] {
        running
            .events
            .send(event("10.0.0.1", "a.example", action))
            .await
            .unwrap();
    }
    running.stop().await;
    assert_eq!(logged(&storage).await, 1);
    assert_eq!(storage.devices().await.unwrap()[0].query_count, 3);
}

#[tokio::test]
async fn a_failing_database_never_blocks_the_queue() {
    let (_dir, storage) = storage().await;
    storage.close().await;
    let running = Running::start(&storage, Arc::default(), false);
    for number in 0..20_000 {
        let domain = format!("h{number}.example");
        let sent = running
            .events
            .send_timeout(
                event("10.0.0.1", &domain, QueryAction::Allowed),
                Duration::from_secs(1),
            )
            .await;
        assert!(sent.is_ok());
    }
    running.stop().await;
}

#[tokio::test]
async fn live_events_have_the_shape_the_frontend_reads() {
    let bus = LiveBus::default();
    let blocked = event("10.0.0.1", "ads.example", QueryAction::Blocked);
    bus.publish_query(&blocked);

    let mut events = bus.subscribe();
    bus.publish_query(&blocked);
    bus.publish(&LiveEvent::RulesUpdated);
    bus.publish(&LiveEvent::StatsTick {
        total: 5,
        blocked: 2,
    });
    let mut next = async || -> Value {
        let message = events.recv().await.unwrap();
        serde_json::from_str(message.as_str()).unwrap()
    };
    assert_eq!(
        next().await,
        json!({ "type": "query", "data": {
            "timestamp": blocked.timestamp.to_string(), "clientIp": "10.0.0.1",
            "domain": "ads.example", "action": "blocked", "blockReason": "custom_rule",
            "responseTimeMs": 2,
        } })
    );
    assert_eq!(next().await, json!({ "type": "rules:updated" }));
    let tick = json!({ "type": "stats:tick", "total": 5, "blocked": 2 });
    assert_eq!(next().await, tick);
}

#[tokio::test(start_paused = true)]
async fn live_queries_are_limited_per_second() {
    let bus = LiveBus::default();
    let mut events = bus.subscribe();
    let query = event("10.0.0.1", "www.example", QueryAction::Cached);
    let mut burst = || {
        for _ in 0..200 {
            bus.publish_query(&query);
        }
        std::iter::from_fn(|| events.try_recv().ok()).count()
    };
    assert_eq!(burst(), 100);
    assert_eq!(burst(), 0);
    tokio::time::advance(Duration::from_secs(1)).await;
    assert_eq!(burst(), 100);
}

#[tokio::test]
async fn rollup_closes_the_previous_hour_and_updates_the_current_one() {
    let (_dir, storage) = storage().await;
    let now = Timestamp::now();
    let hour = now.start_of_hour();
    let previous = hour.minus_millis(Timestamp::HOUR_MS);
    let log = |timestamp, client, domain, action| NewQueryLog {
        timestamp,
        ..event(client, domain, action).into()
    };
    let logs = [
        log(previous, "10.0.0.1", "ads.example", QueryAction::Blocked),
        log(previous, "10.0.0.2", "www.example", QueryAction::Allowed),
        log(hour, "10.0.0.1", "www.example", QueryAction::Cached),
    ];
    storage.insert_query_logs(&logs).await.unwrap();
    for _ in 0..2 {
        let totals = roll_up(&*storage, now).await.unwrap();
        assert_eq!((totals.total, totals.blocked), (1, 0));
    }

    let stats = storage.stats_hourly(previous).await.unwrap();
    assert_eq!(stats.len(), 2);
    assert_eq!(stats[0].hour, previous);
    assert_eq!((stats[0].total_queries, stats[0].blocked_queries), (2, 1));
    assert_eq!(stats[0].unique_clients, 2);
    assert_eq!(stats[0].top_blocked[0].domain, "ads.example");
    assert_eq!(stats[1].hour, hour);
    assert_eq!(stats[1].total_queries, 1);
    assert_eq!(stats[1].top_clients[0].ip, "10.0.0.1");
}
