//! Background tasks: batched query log writer, log retention, device tracker,
//! hourly stats rollup, blocklist sync schedule and the live event bus.
//!
//! The DNS engine reaches this module only through bounded channels.
//!
//! Empty until RDNS-5.
