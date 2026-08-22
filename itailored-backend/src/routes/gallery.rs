use axum::{
    extract::{Multipart, Path, Query, State},
    routing::get,
    Json, Router,
};
use serde::Deserialize;
use uuid::Uuid;

use crate::{
    auth::{Claims, Role, TailorClaims},
    errors::{AppError, AppResult},
    models::{DesignGalleryItem, GalleryCategory, GlobalGalleryItem},
    AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/gallery",         get(list_gallery).post(upload_design))
        .route("/api/gallery/:id",     axum::routing::delete(delete_design))
        // Global feed is at a separate path to avoid conflict with /:id
        .route("/api/global-gallery",  get(global_gallery))
}

#[derive(Deserialize)]
struct GalleryQuery {
    category: Option<String>, // "boys" | "girls"
}

/// The tailor whose gallery is relevant to the caller: the tailor themself,
/// or (for a customer) the tailor who onboarded them.
async fn relevant_tailor_id(state: &AppState, claims: &Claims) -> AppResult<Uuid> {
    match claims.role {
        Role::Tailor | Role::Admin => Ok(claims.sub),
        Role::Customer => {
            let row: Option<Uuid> =
                sqlx::query_scalar("SELECT created_by_tailor_id FROM users WHERE id = $1")
                    .bind(claims.sub)
                    .fetch_one(&state.db)
                    .await?;
            row.ok_or(AppError::NotFound)
        }
    }
}

async fn list_gallery(
    claims: Claims,
    State(state): State<AppState>,
    Query(q): Query<GalleryQuery>,
) -> AppResult<Json<Vec<DesignGalleryItem>>> {
    let tailor_id = relevant_tailor_id(&state, &claims).await?;

    let items: Vec<DesignGalleryItem> = if let Some(category) = q.category {
        let category = match category.to_lowercase().as_str() {
            "boys" => GalleryCategory::Boys,
            "girls" => GalleryCategory::Girls,
            _ => return Err(AppError::BadRequest("category must be 'boys' or 'girls'".into())),
        };
        sqlx::query_as(
            "SELECT * FROM design_gallery WHERE tailor_id = $1 AND category = $2 ORDER BY created_at DESC",
        )
        .bind(tailor_id)
        .bind(category)
        .fetch_all(&state.db)
        .await?
    } else {
        sqlx::query_as("SELECT * FROM design_gallery WHERE tailor_id = $1 ORDER BY created_at DESC")
            .bind(tailor_id)
            .fetch_all(&state.db)
            .await?
    };

    Ok(Json(items))
}

async fn upload_design(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> AppResult<Json<DesignGalleryItem>> {
    let mut category: Option<GalleryCategory> = None;
    let mut title: Option<String> = None;
    let mut description: Option<String> = None;
    let mut image_url: Option<String> = None;

    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError::BadRequest(format!("invalid upload: {e}")))?
    {
        let name = field.name().unwrap_or("").to_string();
        match name.as_str() {
            "category" => {
                let val = field.text().await.unwrap_or_default().to_lowercase();
                category = Some(match val.as_str() {
                    "boys" => GalleryCategory::Boys,
                    "girls" => GalleryCategory::Girls,
                    _ => return Err(AppError::BadRequest("category must be 'boys' or 'girls'".into())),
                });
            }
            "title" => title = Some(field.text().await.unwrap_or_default()),
            "description" => description = Some(field.text().await.unwrap_or_default()),
            "image" => {
                let file_name = field.file_name().unwrap_or("design.jpg").to_string();
                let ext = file_name.rsplit('.').next().unwrap_or("jpg");
                let saved_name = format!("{}.{}", Uuid::new_v4(), ext);
                let path = format!("uploads/gallery/{saved_name}");
                let bytes = field
                    .bytes()
                    .await
                    .map_err(|e| AppError::BadRequest(format!("invalid image data: {e}")))?;
                tokio::fs::write(&path, &bytes)
                    .await
                    .map_err(|e| AppError::Internal(anyhow::anyhow!("failed to save image: {e}")))?;
                image_url = Some(format!("/uploads/gallery/{saved_name}"));
            }
            _ => {}
        }
    }

    let category = category.ok_or(AppError::BadRequest("category is required".into()))?;
    let title = title.ok_or(AppError::BadRequest("title is required".into()))?;
    let image_url = image_url.ok_or(AppError::BadRequest("image file is required".into()))?;

    let item: DesignGalleryItem = sqlx::query_as(
        "INSERT INTO design_gallery (tailor_id, category, title, image_url, description)
         VALUES ($1, $2, $3, $4, $5) RETURNING *",
    )
    .bind(claims.sub)
    .bind(category)
    .bind(title)
    .bind(image_url)
    .bind(description)
    .fetch_one(&state.db)
    .await?;

    Ok(Json(item))
}

async fn delete_design(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    let existing: Option<DesignGalleryItem> =
        sqlx::query_as("SELECT * FROM design_gallery WHERE id = $1 AND tailor_id = $2")
            .bind(id)
            .bind(claims.sub)
            .fetch_optional(&state.db)
            .await?;
    let existing = existing.ok_or(AppError::NotFound)?;

    sqlx::query("DELETE FROM design_gallery WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;

    // Best-effort cleanup of the stored file; failure here shouldn't fail the request.
    if let Some(relative) = existing.image_url.strip_prefix('/') {
        let _ = tokio::fs::remove_file(relative).await;
    }

    Ok(Json(serde_json::json!({ "status": "deleted" })))
}

/// GET /api/gallery/global — all images from all tailors, attributed with tailor info.
/// Public — no auth required.
async fn global_gallery(
    State(state): State<AppState>,
) -> AppResult<Json<Vec<GlobalGalleryItem>>> {
    let items: Vec<GlobalGalleryItem> = sqlx::query_as(
        r#"SELECT
            g.id,
            g.tailor_id,
            u.full_name  AS tailor_username,
            u.brand_name,
            g.category,
            g.title,
            g.image_url,
            g.description,
            g.created_at
         FROM design_gallery g
         JOIN users u ON u.id = g.tailor_id
         WHERE u.is_public = TRUE AND u.is_active = TRUE
         ORDER BY g.created_at DESC"#,
    )
    .fetch_all(&state.db)
    .await?;
    Ok(Json(items))
}
