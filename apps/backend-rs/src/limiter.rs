use std::{
    collections::HashMap,
    hash::{BuildHasher, RandomState},
    net::IpAddr,
    sync::{Mutex, MutexGuard, PoisonError},
};

use tokio::time::{Duration, Instant};

const SHARDS: usize = 16;

struct Bucket {
    tokens: f64,
    refilled: Instant,
}

type Shard = HashMap<IpAddr, Bucket>;

pub struct RateLimiter {
    shards: [Mutex<Shard>; SHARDS],
    hasher: RandomState,
    period: Duration,
    shard_capacity: usize,
}

impl RateLimiter {
    pub fn new(period: Duration, max_clients: usize) -> Self {
        Self {
            shards: std::array::from_fn(|_| Mutex::default()),
            hasher: RandomState::new(),
            period,
            shard_capacity: max_clients.div_ceil(SHARDS),
        }
    }

    pub fn allow(&self, client: IpAddr, limit: f64) -> bool {
        let now = Instant::now();
        let index = self.hasher.hash_one(client) as usize % SHARDS;
        let mut shard = lock(&self.shards[index]);
        if shard.len() >= self.shard_capacity && !shard.contains_key(&client) {
            self.evict_refilled(&mut shard, now);
            if shard.len() >= self.shard_capacity
                && let Some(any) = shard.keys().next().copied()
            {
                shard.remove(&any);
            }
        }
        let bucket = shard.entry(client).or_insert(Bucket {
            tokens: limit,
            refilled: now,
        });
        let elapsed = (now - bucket.refilled).as_secs_f64() / self.period.as_secs_f64();
        bucket.tokens = (bucket.tokens + elapsed * limit).min(limit);
        bucket.refilled = now;
        if bucket.tokens < 1.0 {
            return false;
        }
        bucket.tokens -= 1.0;
        true
    }

    pub fn evict_idle(&self) {
        let now = Instant::now();
        for shard in &self.shards {
            self.evict_refilled(&mut lock(shard), now);
        }
    }

    fn evict_refilled(&self, shard: &mut Shard, now: Instant) {
        shard.retain(|_, bucket| now - bucket.refilled < self.period);
    }

    pub fn clients(&self) -> usize {
        self.shards.iter().map(|shard| lock(shard).len()).sum()
    }
}

fn lock(shard: &Mutex<Shard>) -> MutexGuard<'_, Shard> {
    shard.lock().unwrap_or_else(PoisonError::into_inner)
}

#[cfg(test)]
mod tests {
    use std::net::Ipv4Addr;

    use super::*;

    const SECOND: Duration = Duration::from_secs(1);

    fn ip(n: u32) -> IpAddr {
        Ipv4Addr::from_bits(n).into()
    }

    #[tokio::test(start_paused = true)]
    async fn refills_over_the_period() {
        let limiter = RateLimiter::new(SECOND, 100);
        let allowed = |n| (0..n).filter(|_| limiter.allow(ip(1), 10.0)).count();

        assert_eq!(allowed(15), 10);
        assert!(limiter.allow(ip(2), 10.0));
        tokio::time::advance(SECOND / 2).await;
        assert_eq!(allowed(15), 5);
        tokio::time::advance(SECOND * 60).await;
        assert_eq!(allowed(15), 10);
    }

    #[tokio::test(start_paused = true)]
    async fn memory_is_bounded_and_idle_clients_are_evicted() {
        let limiter = RateLimiter::new(SECOND, 160);
        for client in 0..10_000 {
            limiter.allow(ip(client), 10.0);
        }
        assert!(limiter.clients() <= 160, "{}", limiter.clients());

        tokio::time::advance(SECOND).await;
        limiter.evict_idle();
        assert_eq!(limiter.clients(), 0);
    }
}
