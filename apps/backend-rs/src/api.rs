//! HTTP server. For now it only answers `GET /health`; RDNS-6 adds the REST
//! API, the live WebSocket and the React app.

use std::{sync::Arc, time::Duration};

use axum::{Json, Router, extract::State, http::StatusCode, routing::get};
use serde::Serialize;

use crate::db::Storage;

/// Shorter than the 5 s timeout of the container health check.
const PING_TIMEOUT: Duration = Duration::from_secs(2);

pub fn router(storage: Arc<dyn Storage>) -> Router {
    Router::new()
        .route("/health", get(health))
        .with_state(storage)
}

#[derive(Serialize)]
struct Health {
    status: &'static str,
    dns: bool,
    /// Whether the database answers. The Node backend named the field after its
    /// only database, and the response shape is part of the API contract.
    mongo: bool,
}

async fn health(State(storage): State<Arc<dyn Storage>>) -> (StatusCode, Json<Health>) {
    let mongo = answers(storage.ping()).await;
    let (code, status) = if mongo {
        (StatusCode::OK, "ok")
    } else {
        (StatusCode::SERVICE_UNAVAILABLE, "degraded")
    };
    let health = Health {
        status,
        // No listener exists before RDNS-3.
        dns: false,
        mongo,
    };
    (code, Json(health))
}

async fn answers<E>(ping: impl Future<Output = Result<(), E>>) -> bool {
    matches!(tokio::time::timeout(PING_TIMEOUT, ping).await, Ok(Ok(())))
}

#[cfg(test)]
mod tests {
    use super::answers;

    #[tokio::test(start_paused = true)]
    async fn a_database_that_hangs_does_not_answer() {
        assert!(!answers(std::future::pending::<Result<(), ()>>()).await);
    }
}
