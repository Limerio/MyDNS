//! MyDNS backend: a filtering DNS server with an HTTP API.
//!
//! `docs/architecture.md` describes how the modules fit together and the
//! Raspberry Pi 3B budgets they have to respect.

pub mod api;
pub mod app;
pub mod blocklists;
pub mod config;
pub mod db;
pub mod dns;
pub mod filter;
pub mod limiter;
pub mod live;
pub mod model;
pub mod password;
pub mod workers;
