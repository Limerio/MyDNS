//! Block decisions: blocklist parsing, the compact domain index, its on-disk
//! snapshot, and custom allow/deny rules.
//!
//! Lookups are synchronous and lock-free. Reloads build a new index and swap it
//! in, so queries never wait for one.
//!
//! Empty until RDNS-4.
