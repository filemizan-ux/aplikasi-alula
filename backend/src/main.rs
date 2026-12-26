mod ai;
mod auth;
mod config;
mod db;
mod error;
mod extract;
mod routes;

use std::sync::Arc;

use tower_http::services::{ServeDir, ServeFile};

pub struct AppState {
    pub config: config::Config,
    pub db: db::Db,
    pub ai: ai::Ai,
    pub limiter: auth::Limiter,
}

pub type State = Arc<AppState>;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt().with_target(false).init();

    let config = config::Config::from_env()?;
    let db = db::Db::connect(&config).await?;
    db.migrate().await?;
    let ai = ai::Ai::new(&config)?;

    let static_dir = config.static_dir.clone();
    let port = config.port;
    let state: State = Arc::new(AppState {
        config,
        db,
        ai,
        limiter: auth::Limiter::default(),
    });

    let index = ServeFile::new(format!("{static_dir}/index.html"));
    let app = axum::Router::new()
        .nest("/api", routes::router())
        .fallback_service(ServeDir::new(&static_dir).fallback(index))
        .with_state(state);

    let listener = tokio::net::TcpListener::bind(("0.0.0.0", port)).await?;
    tracing::info!("berjalan di port {port}");
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown())
        .await?;
    Ok(())
}

async fn shutdown() {
    let ctrl_c = tokio::signal::ctrl_c();
    #[cfg(unix)]
    {
        use tokio::signal::unix::{signal, SignalKind};
        let mut term = signal(SignalKind::terminate()).expect("signal handler");
        tokio::select! { _ = ctrl_c => {}, _ = term.recv() => {} }
    }
    #[cfg(not(unix))]
    {
        let _ = ctrl_c.await;
    }
}
