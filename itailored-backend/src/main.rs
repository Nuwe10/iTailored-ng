mod auth;
mod config;
mod db;
mod email;
mod errors;
mod logic;
mod models;
mod paystack;
mod routes;

use axum::extract::DefaultBodyLimit;
use axum::http::{HeaderValue, Method};
use config::Config;
use sqlx::PgPool;
use std::sync::Arc;
use tower_http::{cors::CorsLayer, services::ServeDir, trace::TraceLayer};

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub config: Arc<Config>,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "itailored_backend=info,tower_http=info".into()),
        )
        .init();

    let config = Config::from_env();
    let db = db::create_pool(&config.database_url).await?;
    sqlx::migrate!("./migrations").run(&db).await?;

    std::fs::create_dir_all("uploads/gallery")?;

    let state = AppState {
        db,
        config: Arc::new(config.clone()),
    };

    let cors = CorsLayer::new()
        .allow_origin(tower_http::cors::Any)
        .allow_methods([Method::GET, Method::POST, Method::PUT, Method::PATCH, Method::DELETE])
        .allow_headers(tower_http::cors::Any);

    let app = routes::build_router(state)
        .nest_service("/uploads", ServeDir::new("uploads"))
        .layer(DefaultBodyLimit::max(20 * 1024 * 1024)) // 20 MB — covers large photos
        .layer(cors)
        .layer(TraceLayer::new_for_http());

    let listener = tokio::net::TcpListener::bind(&config.server_addr).await?;
    tracing::info!("iTailored backend listening on {}", config.server_addr);
    axum::serve(listener, app).await?;

    Ok(())
}
