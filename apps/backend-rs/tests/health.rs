use std::sync::Arc;

use async_trait::async_trait;
use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use mydns::{
    api,
    db::{Storage, StorageError},
};
use serde_json::{Value, json};
use tower::ServiceExt;

enum FakeStorage {
    Up,
    Down,
    Hanging,
}

#[async_trait]
impl Storage for FakeStorage {
    async fn ping(&self) -> Result<(), StorageError> {
        match self {
            Self::Up => Ok(()),
            Self::Down => Err(StorageError::new("connection refused")),
            Self::Hanging => std::future::pending().await,
        }
    }

    async fn close(&self) {}
}

async fn health(storage: FakeStorage) -> (StatusCode, Value) {
    let request = Request::get("/health").body(Body::empty()).unwrap();
    let response = api::router(Arc::new(storage))
        .oneshot(request)
        .await
        .unwrap();
    let status = response.status();
    let body = to_bytes(response.into_body(), 1024).await.unwrap();
    (status, serde_json::from_slice(&body).unwrap())
}

#[tokio::test]
async fn ok_when_the_database_answers() {
    let expected = json!({ "status": "ok", "dns": false, "mongo": true });
    assert_eq!(health(FakeStorage::Up).await, (StatusCode::OK, expected));
}

#[tokio::test(start_paused = true)]
async fn degraded_when_the_database_fails_or_hangs() {
    let expected = json!({ "status": "degraded", "dns": false, "mongo": false });
    for storage in [FakeStorage::Down, FakeStorage::Hanging] {
        assert_eq!(
            health(storage).await,
            (StatusCode::SERVICE_UNAVAILABLE, expected.clone())
        );
    }
}
