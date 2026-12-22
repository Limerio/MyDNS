//! Storage behind the [`Storage`] trait. Only this module knows which database
//! is in use.

mod mongodb;
mod postgres;
mod sqlite;

use std::sync::Arc;

use async_trait::async_trait;

use crate::config::DatabaseConfig;

/// What every storage backend provides. RDNS-2 adds the repository operations.
#[async_trait]
pub trait Storage: Send + Sync {
    /// Checks that the database answers.
    async fn ping(&self) -> Result<(), StorageError>;

    /// Flushes and closes connections. Call once, at shutdown.
    async fn close(&self);
}

/// A storage failure. The driver error stays private, so callers cannot depend
/// on which database is in use.
#[derive(Debug, thiserror::Error)]
#[error("storage: {0}")]
pub struct StorageError(#[source] Box<dyn std::error::Error + Send + Sync>);

impl StorageError {
    pub fn new(source: impl Into<Box<dyn std::error::Error + Send + Sync>>) -> Self {
        Self(source.into())
    }
}

/// Opens the configured backend and checks that it answers.
pub async fn connect(config: &DatabaseConfig) -> Result<Arc<dyn Storage>, StorageError> {
    let storage: Arc<dyn Storage> = match config {
        DatabaseConfig::Sqlite { path } => Arc::new(sqlite::SqliteStorage::open(path).await?),
        DatabaseConfig::Postgres { url } => {
            Arc::new(postgres::PostgresStorage::connect(url.expose()).await?)
        }
        DatabaseConfig::Mongodb { uri } => {
            Arc::new(mongodb::MongodbStorage::connect(uri.expose()).await?)
        }
    };
    storage.ping().await?;
    Ok(storage)
}
