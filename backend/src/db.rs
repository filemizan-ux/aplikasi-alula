//! Akses PostgreSQL.
//!
//! Supabase "transaction pooler" (port 6543) tidak mendukung prepared statement,
//! jadi semua query memakai `query_typed` (satu kali kirim, tanpa nama).

use std::time::Duration;

use anyhow::{Context, Result};
use deadpool_postgres::{Manager, ManagerConfig, Pool, RecyclingMethod, Runtime};
use native_tls::{Certificate, TlsConnector};
use postgres_native_tls::MakeTlsConnector;
use tokio_postgres::config::SslMode;

use crate::config::Config;

pub struct Db {
    pool: Pool,
}

impl Db {
    pub async fn connect(config: &Config) -> Result<Self> {
        let mut pg: tokio_postgres::Config = config
            .database_url
            .parse()
            .context("DATABASE_URL tidak valid")?;
        if !config.database_url.contains("sslmode=disable") {
            pg.ssl_mode(SslMode::Require);
        }
        pg.connect_timeout(Duration::from_secs(15));

        // Sertifikat pooler Supabase ditandatangani CA milik Supabase sendiri.
        // Tanpa DATABASE_CA_CERT koneksi tetap terenkripsi, tetapi sertifikat
        // tidak diverifikasi (setara sslmode=require).
        let mut tls = TlsConnector::builder();
        match &config.database_ca_cert {
            Some(pem) => {
                tls.add_root_certificate(Certificate::from_pem(pem.as_bytes())?);
            }
            None => {
                tls.danger_accept_invalid_certs(true);
                tls.danger_accept_invalid_hostnames(true);
            }
        }
        let manager = Manager::from_config(
            pg,
            MakeTlsConnector::new(tls.build()?),
            ManagerConfig {
                recycling_method: RecyclingMethod::Fast,
            },
        );
        let pool = Pool::builder(manager)
            .max_size(5)
            .wait_timeout(Some(Duration::from_secs(20)))
            .runtime(Runtime::Tokio1)
            .build()?;
        Ok(Db { pool })
    }

    pub async fn migrate(&self) -> Result<()> {
        let client = self.pool.get().await.context("gagal terhubung ke database")?;
        client
            .batch_execute(include_str!("../../supabase/schema.sql"))
            .await
            .context("gagal menyiapkan tabel")?;
        Ok(())
    }

    pub async fn client(&self) -> Result<deadpool_postgres::Client, deadpool_postgres::PoolError> {
        self.pool.get().await
    }
}
