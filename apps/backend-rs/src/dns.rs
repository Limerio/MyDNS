//! DNS engine: UDP and TCP listeners, wire format, response cache, upstream
//! resolver and per-client rate limiting.
//!
//! Asks a filter function for a decision and hands finished queries to a
//! bounded channel. It never calls `db`: nothing on the query path may wait for
//! storage.

mod cache;
mod engine;
mod server;
mod upstream;
pub mod wire;

pub use engine::{Answer, Engine, Filter, Forward, QueryEvent, Transport};
pub use server::Server;
pub use upstream::parse_address;
