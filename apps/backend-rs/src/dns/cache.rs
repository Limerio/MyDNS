use std::{
    hash::{BuildHasher, RandomState},
    num::NonZeroUsize,
    sync::{
        Mutex, PoisonError,
        atomic::{AtomicU64, Ordering::Relaxed},
    },
};

use lru::LruCache;
use tokio::time::{Duration, Instant};

use super::wire::{self, CacheKey, Lifetime, Query};
use crate::model::Settings;

const SHARDS: usize = 16;
const MAX_RESPONSE_LEN: usize = 4096;

struct Entry {
    response: Box<[u8]>,
    ttl_offsets: Box<[u16]>,
    stored: Instant,
    expires: Instant,
}

type Shard = Mutex<LruCache<Box<[u8]>, Entry>>;

pub struct Cache {
    shards: [Shard; SHARDS],
    hasher: RandomState,
    hits: AtomicU64,
    misses: AtomicU64,
}

fn shard_capacity(settings: &Settings) -> NonZeroUsize {
    let entries = usize::try_from(settings.cache_max_entries).unwrap_or(0);
    NonZeroUsize::new(entries / SHARDS).unwrap_or(NonZeroUsize::MIN)
}

impl Cache {
    pub fn new(settings: &Settings) -> Self {
        let capacity = shard_capacity(settings);
        Self {
            shards: std::array::from_fn(|_| Mutex::new(LruCache::new(capacity))),
            hasher: RandomState::new(),
            hits: AtomicU64::new(0),
            misses: AtomicU64::new(0),
        }
    }

    fn shard(&self, key: &[u8]) -> &Shard {
        &self.shards[self.hasher.hash_one(key) as usize % SHARDS]
    }

    pub fn resize(&self, settings: &Settings) {
        let capacity = shard_capacity(settings);
        for shard in &self.shards {
            lock(shard).resize(capacity);
        }
    }

    pub fn get(&self, key: &CacheKey, query: &Query, out: &mut Vec<u8>) -> bool {
        let found = self.read(key.as_bytes(), out);
        if found {
            query.adopt(out);
        }
        let counter = if found { &self.hits } else { &self.misses };
        counter.fetch_add(1, Relaxed);
        found
    }

    fn read(&self, key: &[u8], out: &mut Vec<u8>) -> bool {
        let now = Instant::now();
        let mut shard = lock(self.shard(key));
        let Some(entry) = shard.get(key) else {
            return false;
        };
        if now >= entry.expires {
            shard.pop(key);
            return false;
        }
        out.clear();
        out.extend_from_slice(&entry.response);
        let elapsed = (now - entry.stored).as_secs();
        wire::age_ttls(out, &entry.ttl_offsets, elapsed as u32);
        true
    }

    pub fn insert(&self, key: &CacheKey, response: &[u8], settings: &Settings) {
        if response.len() > MAX_RESPONSE_LEN {
            return;
        }
        let Some(lifetime) = Lifetime::of(response) else {
            return;
        };
        let ttl = i64::from(lifetime.ttl)
            .max(settings.cache_min_ttl)
            .min(settings.cache_max_ttl);
        let Ok(ttl @ 1..) = u64::try_from(ttl) else {
            return;
        };
        let now = Instant::now();
        let entry = Entry {
            response: response.into(),
            ttl_offsets: lifetime.ttl_offsets,
            stored: now,
            expires: now + Duration::from_secs(ttl.min(u32::MAX.into())),
        };
        let key = key.as_bytes();
        lock(self.shard(key)).put(key.into(), entry);
    }

    pub fn flush(&self) {
        for shard in &self.shards {
            lock(shard).clear();
        }
    }

    pub fn len(&self) -> usize {
        self.shards.iter().map(|shard| lock(shard).len()).sum()
    }

    pub fn hits(&self) -> u64 {
        self.hits.load(Relaxed)
    }

    pub fn misses(&self) -> u64 {
        self.misses.load(Relaxed)
    }
}

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}
