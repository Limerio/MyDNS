use std::{collections::HashMap, net::IpAddr, sync::Arc};

use tokio::{
    sync::mpsc,
    task::JoinHandle,
    time::{Duration, MissedTickBehavior, interval},
};
use tracing::{error, warn};

use crate::{
    db::{Storage, StorageError},
    dns::QueryEvent,
    live::LiveBus,
    model::{DeviceActivity, NewQueryLog, QueryAction, Settings},
};

const FLUSH_INTERVAL: Duration = Duration::from_secs(2);
const BATCH: usize = 500;
const MAX_PENDING: usize = 4096;
const RECEIVE_BATCH: usize = 256;

type SettingsReader = dyn Fn() -> Arc<Settings> + Send + Sync;

#[derive(Default)]
struct Pending {
    logs: Vec<NewQueryLog>,
    devices: HashMap<IpAddr, DeviceActivity>,
}

struct WriteFailure {
    pending: Pending,
    error: StorageError,
}

type Write = JoinHandle<Result<(), WriteFailure>>;

pub struct Recorder {
    storage: Arc<dyn Storage>,
    live: Arc<LiveBus>,
    settings: Box<SettingsReader>,
    pending: Pending,
    dropped: u64,
    failing: bool,
}

impl Recorder {
    pub fn new(
        storage: Arc<dyn Storage>,
        live: Arc<LiveBus>,
        settings: Box<SettingsReader>,
    ) -> Self {
        Self {
            storage,
            live,
            settings,
            pending: Pending::default(),
            dropped: 0,
            failing: false,
        }
    }

    pub async fn run(
        mut self,
        mut events: mpsc::Receiver<QueryEvent>,
        shutdown: impl Future<Output = ()>,
    ) {
        let mut ticks = interval(FLUSH_INTERVAL);
        ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
        let mut received = Vec::with_capacity(RECEIVE_BATCH);
        let mut write: Option<Write> = None;
        tokio::pin!(shutdown);
        loop {
            tokio::select! {
                biased;
                () = &mut shutdown => break,
                result = finished(&mut write), if write.is_some() => {
                    write = None;
                    self.settle(result);
                }
                _ = ticks.tick() => {
                    self.report_dropped();
                    if write.is_none() {
                        write = self.start_write();
                    }
                }
                count = events.recv_many(&mut received, RECEIVE_BATCH) => {
                    if count == 0 {
                        break;
                    }
                    self.record_all(&mut received);
                    if write.is_none() && !self.failing && self.pending.logs.len() >= BATCH {
                        write = self.start_write();
                    }
                }
            }
        }

        events.close();
        while events.recv_many(&mut received, RECEIVE_BATCH).await > 0 {
            self.record_all(&mut received);
        }
        let result = finished(&mut write).await;
        self.settle(result);
        let result = finished(&mut self.start_write()).await;
        self.settle(result);
        self.report_dropped();
    }

    fn record_all(&mut self, events: &mut Vec<QueryEvent>) {
        let blocked_only = (self.settings)().log_blocked_only;
        for event in events.drain(..) {
            self.track_device(&event);
            if blocked_only && event.action != QueryAction::Blocked {
                continue;
            }
            self.live.publish_query(&event);
            if self.pending.logs.len() < MAX_PENDING {
                self.pending.logs.push(event.into());
            } else {
                self.dropped += 1;
            }
        }
    }

    fn track_device(&mut self, event: &QueryEvent) {
        let devices = &mut self.pending.devices;
        if devices.len() >= MAX_PENDING && !devices.contains_key(&event.client) {
            return;
        }
        let device = devices
            .entry(event.client)
            .or_insert_with(|| DeviceActivity {
                ip: event.client.to_string(),
                first_seen: event.timestamp,
                last_seen: event.timestamp,
                queries: 0,
                blocked: 0,
            });
        device.last_seen = device.last_seen.max(event.timestamp);
        device.queries += 1;
        device.blocked += i64::from(event.action == QueryAction::Blocked);
    }

    fn start_write(&mut self) -> Option<Write> {
        let pending = std::mem::take(&mut self.pending);
        if pending.logs.is_empty() && pending.devices.is_empty() {
            return None;
        }
        Some(tokio::spawn(write_pending(self.storage.clone(), pending)))
    }

    fn settle(&mut self, result: Result<(), WriteFailure>) {
        self.failing = result.is_err();
        let Err(WriteFailure { pending, error }) = result else {
            return;
        };
        error!(%error, "cannot write query logs, will retry");
        let newer = std::mem::replace(&mut self.pending, pending);
        let room = MAX_PENDING.saturating_sub(self.pending.logs.len());
        self.dropped += newer.logs.len().saturating_sub(room) as u64;
        self.pending.logs.extend(newer.logs.into_iter().take(room));
        for (client, activity) in newer.devices {
            self.pending
                .devices
                .entry(client)
                .and_modify(|device| {
                    device.last_seen = activity.last_seen;
                    device.queries += activity.queries;
                    device.blocked += activity.blocked;
                })
                .or_insert(activity);
        }
    }

    fn report_dropped(&mut self) {
        let dropped = std::mem::take(&mut self.dropped);
        if dropped > 0 {
            warn!(dropped, "storage is too slow, query logs were dropped");
        }
    }
}

async fn finished(write: &mut Option<Write>) -> Result<(), WriteFailure> {
    let Some(write) = write else { return Ok(()) };
    write.await.unwrap_or_else(|error| {
        Err(WriteFailure {
            pending: Pending::default(),
            error: StorageError::new(error),
        })
    })
}

async fn write_pending(
    storage: Arc<dyn Storage>,
    mut pending: Pending,
) -> Result<(), WriteFailure> {
    if let Err(error) = storage.insert_query_logs(&pending.logs).await {
        return Err(WriteFailure { pending, error });
    }
    pending.logs.clear();
    let devices: Vec<_> = pending.devices.values().cloned().collect();
    if let Err(error) = storage.record_devices(&devices).await {
        return Err(WriteFailure { pending, error });
    }
    Ok(())
}
