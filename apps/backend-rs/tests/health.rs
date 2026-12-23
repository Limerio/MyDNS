use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use mydns::{api, config::DatabaseConfig, db};
use serde_json::{Value, json};
use tower::ServiceExt;

#[tokio::test]
async fn follows_whether_the_database_answers() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("mydns.db");
    let storage = db::connect(&DatabaseConfig::Sqlite { path }).await.unwrap();
    let app = api::router(storage.clone());
    let health = async || -> (StatusCode, Value) {
        let request = Request::get("/health").body(Body::empty()).unwrap();
        let response = app.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let body = to_bytes(response.into_body(), 1024).await.unwrap();
        (status, serde_json::from_slice(&body).unwrap())
    };

    let up = json!({ "status": "ok", "dns": false, "mongo": true });
    assert_eq!(health().await, (StatusCode::OK, up));

    storage.close().await;
    let down = json!({ "status": "degraded", "dns": false, "mongo": false });
    assert_eq!(health().await, (StatusCode::SERVICE_UNAVAILABLE, down));
}
