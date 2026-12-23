use sqlx::{
    PgPool, Postgres,
    postgres::{PgPoolOptions, PgRow},
};

use super::{
    StorageError,
    sql::{impl_sql_storage, migrator},
};

const MAX_CONNECTIONS: u32 = 5;

pub struct PostgresStorage {
    pool: PgPool,
}

impl PostgresStorage {
    pub async fn connect(url: &str) -> Result<Self, StorageError> {
        let pool = PgPoolOptions::new()
            .max_connections(MAX_CONNECTIONS)
            .connect(url)
            .await
            .map_err(StorageError::new)?;
        migrator(&[(
            1,
            "init",
            include_str!("../../migrations/postgres/0001_init.sql"),
        )])
        .run(&pool)
        .await
        .map_err(StorageError::new)?;
        Ok(Self { pool })
    }
}

impl_sql_storage!(
    PostgresStorage,
    Postgres,
    PgRow,
    regex = "~",
    greatest = "GREATEST",
    least = "LEAST"
);
