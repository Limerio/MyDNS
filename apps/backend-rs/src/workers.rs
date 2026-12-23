//! Background tasks: batched query log writer, device tracker, log retention
//! and hourly stats rollup.
//!
//! The DNS engine reaches this module only through a bounded channel.

mod maintenance;
mod recorder;

pub use maintenance::{Maintenance, roll_up};
pub use recorder::Recorder;

pub const EVENT_QUEUE: usize = 4096;
