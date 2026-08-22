/// Admin routes — user management, content moderation.
/// All routes require admin JWT.
use axum::{
    extract::{Path, Query, State},
    routing::{delete, get, patch},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    auth::AdminClaims,
    errors::{AppError, AppResult},
    models::{PublicUser, User},
    AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/admin/users",              get(list_users))
        .route("/api/admin/users/:id",          get(get_user).delete(delete_user))
        .route("/api/admin/users/:id/activate", patch(activate_user))
        .route("/api/admin/users/:id/deactivate", patch(deactivate_user))
        .route("/api/admin/gallery/:id",        delete(delete_gallery_item))
        .route("/api/admin/reviews/:id",        delete(delete_review))
}

const USER_COLUMNS: &str =
    "id, role, full_name, email, phone, password_hash, brand_name, daily_capacity, \
     created_by_tailor_id, must_change_password, \
     address, city, latitude, longitude, business_description, categories, \
     is_public, is_active, self_registered, created_at, updated_at";

#[derive(Deserialize)]
struct UserListQuery {
    role: Option<String>,
    page: Option<i64>,
    per_page: Option<i64>,
}

async fn list_users(
    AdminClaims(_claims): AdminClaims,
    State(state): State<AppState>,
    Query(q): Query<UserListQuery>,
) -> AppResult<Json<Vec<PublicUser>>> {
    let page = q.page.unwrap_or(1).max(1);
    let per_page = q.per_page.unwrap_or(50).min(200);
    let offset = (page - 1) * per_page;

    let users: Vec<User> = if let Some(role) = q.role {
        let sql = format!(
            "SELECT {USER_COLUMNS} FROM users WHERE role = $1::user_role ORDER BY created_at DESC LIMIT $2 OFFSET $3"
        );
        sqlx::query_as(&sql)
            .bind(role)
            .bind(per_page)
            .bind(offset)
            .fetch_all(&state.db)
            .await?
    } else {
        let sql = format!(
            "SELECT {USER_COLUMNS} FROM users ORDER BY created_at DESC LIMIT $1 OFFSET $2"
        );
        sqlx::query_as(&sql)
            .bind(per_page)
            .bind(offset)
            .fetch_all(&state.db)
            .await?
    };

    Ok(Json(users.into_iter().map(Into::into).collect()))
}

async fn get_user(
    AdminClaims(_claims): AdminClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<PublicUser>> {
    let sql = format!("SELECT {USER_COLUMNS} FROM users WHERE id = $1");
    let user: User = sqlx::query_as(&sql)
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;
    Ok(Json(user.into()))
}

async fn delete_user(
    AdminClaims(_claims): AdminClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    let affected = sqlx::query("DELETE FROM users WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?
        .rows_affected();
    if affected == 0 {
        return Err(AppError::NotFound);
    }
    Ok(serde_json::json!({ "status": "user deleted" }).into())
}

async fn activate_user(
    AdminClaims(_claims): AdminClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    sqlx::query("UPDATE users SET is_active = TRUE, updated_at = now() WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    Ok(serde_json::json!({ "status": "activated" }).into())
}

async fn deactivate_user(
    AdminClaims(_claims): AdminClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    sqlx::query("UPDATE users SET is_active = FALSE, updated_at = now() WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    Ok(serde_json::json!({ "status": "deactivated" }).into())
}

async fn delete_gallery_item(
    AdminClaims(_claims): AdminClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    let image_url: Option<String> =
        sqlx::query_scalar("SELECT image_url FROM design_gallery WHERE id = $1")
            .bind(id)
            .fetch_optional(&state.db)
            .await?;

    let affected = sqlx::query("DELETE FROM design_gallery WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?
        .rows_affected();

    if affected == 0 {
        return Err(AppError::NotFound);
    }

    if let Some(relative) = image_url.as_deref().and_then(|u| u.strip_prefix('/')) {
        let _ = tokio::fs::remove_file(relative).await;
    }

    Ok(serde_json::json!({ "status": "gallery item deleted" }).into())
}

async fn delete_review(
    AdminClaims(_claims): AdminClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    let affected = sqlx::query("DELETE FROM reviews WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?
        .rows_affected();
    if affected == 0 {
        return Err(AppError::NotFound);
    }
    Ok(serde_json::json!({ "status": "review deleted" }).into())
}
