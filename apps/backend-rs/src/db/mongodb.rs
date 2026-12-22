use async_trait::async_trait;
use mongodb::{Client, bson::doc};

use super::{Storage, StorageError};

pub struct MongodbStorage {
    client: Client,
}

impl MongodbStorage {
    /// Parses the URI only: the driver connects on first use.
    pub async fn connect(uri: &str) -> Result<Self, StorageError> {
        let client = Client::with_uri_str(uri).await.map_err(StorageError::new)?;
        Ok(Self { client })
    }
}

#[async_trait]
impl Storage for MongodbStorage {
    async fn ping(&self) -> Result<(), StorageError> {
        let admin = self.client.database("admin");
        admin
            .run_command(doc! { "ping": 1 })
            .await
            .map_err(StorageError::new)?;
        Ok(())
    }

    async fn close(&self) {
        self.client.clone().shutdown().await;
    }
}
