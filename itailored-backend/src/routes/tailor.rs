/// Tailor-specific routes: analytics, privacy toggles.
use axum::{
    extract::State,
    routing::{get, post},
    Json, Router,
};
use bigdecimal::BigDecimal;

use crate::{
    auth::TailorClaims,
    errors::AppResult,
    models::TailorAnalytics,
    AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/tailor/analytics",        get(get_analytics))
        .route("/api/tailor/privacy/hide",     post(hide_profile))
        .route("/api/tailor/privacy/show",     post(show_profile))
        .route("/api/tailor/privacy/deactivate", post(deactivate_account))
}

// ── Analytics ─────────────────────────────────────────────────────────────────

async fn get_analytics(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
) -> AppResult<Json<TailorAnalytics>> {
    let tailor_id = claims.sub;

    // Orders completed
    let orders_completed: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM orders
         WHERE tailor_id = $1 AND status IN ('completed', 'delivered')"
    )
    .bind(tailor_id)
    .fetch_one(&state.db)
    .await?;

    // Rating
    let (avg_rating, review_count): (Option<f64>, i64) = {
        let row = sqlx::query!(
            r#"SELECT
                AVG(rating::float8) AS avg_rating,
                COUNT(*)            AS "count!: i64"
             FROM reviews WHERE tailor_id = $1"#,
            tailor_id
        )
        .fetch_one(&state.db)
        .await?;
        (row.avg_rating, row.count)
    };

    // Average response time: average hours between order placed_at and accepted_at
    let avg_response_time_hours: Option<f64> = sqlx::query_scalar(
        r#"SELECT AVG(EXTRACT(EPOCH FROM (accepted_at - placed_at)) / 3600.0)
           FROM orders
           WHERE tailor_id = $1 AND accepted_at IS NOT NULL"#
    )
    .bind(tailor_id)
    .fetch_one(&state.db)
    .await?;

    // All-time income (successful payments)
    let total_income: BigDecimal = sqlx::query_scalar(
        "SELECT COALESCE(SUM(p.amount), 0)
         FROM payments p
         JOIN orders o ON o.id = p.order_id
         WHERE o.tailor_id = $1 AND p.status = 'successful'"
    )
    .bind(tailor_id)
    .fetch_one(&state.db)
    .await?;

    // This month's income
    let income_this_month: BigDecimal = sqlx::query_scalar(
        "SELECT COALESCE(SUM(p.amount), 0)
         FROM payments p
         JOIN orders o ON o.id = p.order_id
         WHERE o.tailor_id = $1
           AND p.status = 'successful'
           AND p.created_at >= DATE_TRUNC('month', now())"
    )
    .bind(tailor_id)
    .fetch_one(&state.db)
    .await?;

    Ok(Json(TailorAnalytics {
        orders_completed,
        avg_rating,
        review_count,
        avg_response_time_hours,
        total_income,
        income_this_month,
    }))
}

// ── Privacy ───────────────────────────────────────────────────────────────────

/// Hides the tailor's profile from public listing (profile still accessible via direct URL)
async fn hide_profile(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
) -> AppResult<Json<serde_json::Value>> {
    sqlx::query("UPDATE users SET is_public = FALSE, updated_at = now() WHERE id = $1")
        .bind(claims.sub)
        .execute(&state.db)
        .await?;
    Ok(serde_json::json!({ "status": "profile hidden" }).into())
}

/// Makes the tailor's profile publicly visible again
async fn show_profile(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
) -> AppResult<Json<serde_json::Value>> {
    sqlx::query("UPDATE users SET is_public = TRUE, updated_at = now() WHERE id = $1")
        .bind(claims.sub)
        .execute(&state.db)
        .await?;
    Ok(serde_json::json!({ "status": "profile visible" }).into())
}

/// Soft-deactivates the account — user can no longer log in
async fn deactivate_account(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
) -> AppResult<Json<serde_json::Value>> {
    sqlx::query(
        "UPDATE users SET is_active = FALSE, is_public = FALSE, updated_at = now() WHERE id = $1"
    )
    .bind(claims.sub)
    .execute(&state.db)
    .await?;
    Ok(serde_json::json!({ "status": "account deactivated" }).into())
}
