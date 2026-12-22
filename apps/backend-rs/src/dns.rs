//! DNS engine: UDP and TCP listeners, wire format, response cache, upstream
//! resolver and per-client rate limiting.
//!
//! Asks `filter` for a decision and hands finished queries to `workers`. It
//! never calls `db`: nothing on the query path may wait for storage.
//!
//! Empty until RDNS-3.
