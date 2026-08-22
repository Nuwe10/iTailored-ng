use axum::{extract::State, routing::get, Json, Router};
use serde::Serialize;

use crate::{auth::TailorClaims, errors::AppResult, logic, AppState};

pub fn routes() -> Router<AppState> {
    Router::new().route("/api/workload", get(get_workload))
}

#[derive(Serialize)]
struct WorkloadResponse {
    active_order_count: i64,
    capacity: i32,
    utilization_percent: f64,
    is_over_capacity: bool,
}

async fn get_workload(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
) -> AppResult<Json<WorkloadResponse>> {
    let capacity: i32 = sqlx::query_scalar("SELECT daily_capacity FROM users WHERE id = $1")
        .bind(claims.sub)
        .fetch_one(&state.db)
        .await?;
    let active_order_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM orders WHERE tailor_id = $1 AND status IN ('pending', 'accepted', 'in_progress')",
    )
    .bind(claims.sub)
    .fetch_one(&state.db)
    .await?;

    let report = logic::build_workload_report(active_order_count, capacity);

    // Keep a snapshot for historical reporting, per the WORKLOAD entity in the ERD.
    sqlx::query(
        "INSERT INTO workload_snapshots (tailor_id, active_order_count, capacity) VALUES ($1, $2, $3)",
    )
    .bind(claims.sub)
    .bind(active_order_count)
    .bind(capacity)
    .execute(&state.db)
    .await?;

    Ok(Json(WorkloadResponse {
        active_order_count: report.active_order_count,
        capacity: report.capacity,
        utilization_percent: report.utilization_percent,
        is_over_capacity: report.is_over_capacity,
    }))
}
