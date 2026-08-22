mod admin;
mod auth_routes;
mod customers;
mod gallery;
mod marketplace;
mod messages;
mod notifications;
mod orders;
mod payments;
mod tailor;
mod workload;

use axum::{routing::get, Router};

use crate::AppState;

pub fn build_router(state: AppState) -> Router {
    Router::new()
        .route("/health", get(|| async { "ok" }))
        .merge(auth_routes::routes())
        .merge(customers::routes())
        .merge(gallery::routes())
        .merge(marketplace::routes())
        .merge(orders::routes())
        .merge(workload::routes())
        .merge(messages::routes())
        .merge(notifications::routes())
        .merge(payments::routes())
        .merge(tailor::routes())
        .merge(admin::routes())
        .with_state(state)
}
