/// Marketplace routes — public tailor discovery, reviews, and My Tailors watchlist.
///
/// Public endpoints (no auth required):
///   GET  /api/tailors                  — browse tailors
///   GET  /api/tailors/:id              — tailor public profile
///   GET  /api/tailors/:id/qr           — QR code PNG for the tailor's profile URL
///   GET  /api/tailors/:id/gallery      — tailor's portfolio images
///
/// Authenticated endpoints:
///   POST   /api/tailors/:id/reviews    — leave a review (customer, after completed order)
///   GET    /api/tailors/:id/reviews    — list reviews for a tailor
///   POST   /api/my-tailors/:id         — save tailor to watchlist
///   DELETE /api/my-tailors/:id         — remove tailor from watchlist
///   GET    /api/my-tailors             — list saved tailors
use axum::{
    extract::{Path, Query, State},
    http::header,
    response::IntoResponse,
    routing::{delete, get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    auth::{Claims, CustomerClaims, Role},
    errors::{AppError, AppResult},
    models::{DesignGalleryItem, MyTailorEntry, PublicUser, Review, TailorProfile, User},
    AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        // Public tailor discovery
        .route("/api/tailors",              get(list_tailors))
        .route("/api/tailors/:id",          get(get_tailor_profile))
        .route("/api/tailors/:id/qr",       get(get_tailor_qr))
        .route("/api/tailors/:id/gallery",  get(get_tailor_gallery))
        // Reviews
        .route("/api/tailors/:id/reviews",  get(list_reviews).post(post_review))
        // My Tailors watchlist
        .route("/api/my-tailors",           get(list_my_tailors))
        .route("/api/my-tailors/:id",       post(save_tailor).delete(remove_tailor))
}

const USER_COLUMNS: &str =
    "id, role, full_name, email, phone, password_hash, brand_name, daily_capacity, \
     created_by_tailor_id, must_change_password, \
     address, city, latitude, longitude, business_description, categories, \
     is_public, is_active, self_registered, created_at, updated_at";

// ── Browse tailors ─────────────────────────────────────────────────────────────

#[derive(Deserialize)]
struct TailorListQuery {
    city: Option<String>,
    search: Option<String>,   // searches brand_name / full_name
    page: Option<i64>,
    per_page: Option<i64>,
}

async fn list_tailors(
    State(state): State<AppState>,
    Query(q): Query<TailorListQuery>,
) -> AppResult<Json<Vec<TailorProfile>>> {
    let page = q.page.unwrap_or(1).max(1);
    let per_page = q.per_page.unwrap_or(20).min(100);
    let offset = (page - 1) * per_page;

    let search_pat = q.search.as_deref().map(|s| format!("%{s}%"));
    let city_pat   = q.city.as_deref().map(|s| format!("%{s}%"));

    // Pull tailors with their rating data from the view in one query
    let rows = sqlx::query!(
        r#"
        SELECT
            u.id, u.role AS "role: crate::models::UserRole",
            u.full_name, u.email, u.phone, u.password_hash, u.brand_name,
            u.daily_capacity, u.created_by_tailor_id, u.must_change_password,
            u.address, u.city, u.latitude, u.longitude,
            u.business_description, u.categories,
            u.is_public, u.is_active, u.self_registered,
            u.created_at, u.updated_at,
            COALESCE(tr.avg_rating, 0.0)  AS "avg_rating!: f64",
            COALESCE(tr.review_count, 0)  AS "review_count!: i64"
        FROM users u
        LEFT JOIN tailor_ratings tr ON tr.tailor_id = u.id
        WHERE u.role = 'tailor'
          AND u.is_public  = TRUE
          AND u.is_active  = TRUE
          AND ($1::TEXT IS NULL OR u.city ILIKE $1)
          AND ($2::TEXT IS NULL OR u.brand_name ILIKE $2 OR u.full_name ILIKE $2)
        ORDER BY COALESCE(tr.avg_rating, 0) DESC, u.created_at DESC
        LIMIT $3 OFFSET $4
        "#,
        city_pat,
        search_pat,
        per_page,
        offset,
    )
    .fetch_all(&state.db)
    .await?;

    let profiles: Vec<TailorProfile> = rows
        .into_iter()
        .map(|r| {
            let user = PublicUser {
                id: r.id,
                role: r.role,
                full_name: r.full_name,
                email: r.email,
                phone: r.phone,
                brand_name: r.brand_name,
                must_change_password: r.must_change_password,
                address: r.address,
                city: r.city,
                latitude: r.latitude,
                longitude: r.longitude,
                business_description: r.business_description,
                categories: r.categories,
                is_public: r.is_public,
                is_active: r.is_active,
            };
            TailorProfile {
                user,
                avg_rating: Some(r.avg_rating).filter(|&v| v > 0.0),
                review_count: r.review_count,
            }
        })
        .collect();

    Ok(Json(profiles))
}

// ── Single tailor profile ──────────────────────────────────────────────────────

async fn get_tailor_profile(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<TailorProfile>> {
    let row = sqlx::query!(
        r#"
        SELECT
            u.id, u.role AS "role: crate::models::UserRole",
            u.full_name, u.email, u.phone, u.password_hash, u.brand_name,
            u.daily_capacity, u.created_by_tailor_id, u.must_change_password,
            u.address, u.city, u.latitude, u.longitude,
            u.business_description, u.categories,
            u.is_public, u.is_active, u.self_registered,
            u.created_at, u.updated_at,
            COALESCE(tr.avg_rating, 0.0)  AS "avg_rating!: f64",
            COALESCE(tr.review_count, 0)  AS "review_count!: i64"
        FROM users u
        LEFT JOIN tailor_ratings tr ON tr.tailor_id = u.id
        WHERE u.id = $1 AND u.role = 'tailor'
        "#,
        id,
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;

    if !row.is_public || !row.is_active {
        return Err(AppError::NotFound);
    }

    let user = PublicUser {
        id: row.id,
        role: row.role,
        full_name: row.full_name,
        email: row.email,
        phone: row.phone,
        brand_name: row.brand_name,
        must_change_password: row.must_change_password,
        address: row.address,
        city: row.city,
        latitude: row.latitude,
        longitude: row.longitude,
        business_description: row.business_description,
        categories: row.categories,
        is_public: row.is_public,
        is_active: row.is_active,
    };
    Ok(Json(TailorProfile {
        user,
        avg_rating: Some(row.avg_rating).filter(|&v| v > 0.0),
        review_count: row.review_count,
    }))
}

// ── QR code ────────────────────────────────────────────────────────────────────
// Returns a PNG QR code whose content is the tailor's public profile URL.

async fn get_tailor_qr(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<impl IntoResponse> {
    // Verify the tailor exists
    let exists: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM users WHERE id = $1 AND role = 'tailor' AND is_active = TRUE)"
    )
    .bind(id)
    .fetch_one(&state.db)
    .await?;
    if !exists {
        return Err(AppError::NotFound);
    }

    // Build the URL that the QR code should point to (frontend profile page)
    let frontend_base = state.config.frontend_base_url.trim_end_matches('/');
    let profile_url = format!("{frontend_base}/tailors/{id}");

    // Generate QR code PNG. With the "image" feature enabled, Luma<u8> implements
    // qrcode::render::Pixel so we can render directly to a greyscale ImageBuffer.
    use qrcode::QrCode;
    use image::Luma;

    let code = QrCode::new(profile_url.as_bytes())
        .map_err(|e| AppError::Internal(anyhow::anyhow!("QR encode error: {e}")))?;

    let img = code
        .render::<Luma<u8>>()
        .min_dimensions(280, 280)
        .build();

    let mut png_bytes: Vec<u8> = Vec::new();
    {
        use image::ImageFormat;
        let mut cursor = std::io::Cursor::new(&mut png_bytes);
        img.write_to(&mut cursor, ImageFormat::Png)
            .map_err(|e| AppError::Internal(anyhow::anyhow!("PNG encode error: {e}")))?;
    }

    Ok((
        [(header::CONTENT_TYPE, "image/png")],
        png_bytes,
    ))
}

// ── Tailor gallery ─────────────────────────────────────────────────────────────

async fn get_tailor_gallery(
    State(state): State<AppState>,
    Path(tailor_id): Path<Uuid>,
) -> AppResult<Json<Vec<DesignGalleryItem>>> {
    let items: Vec<DesignGalleryItem> = sqlx::query_as(
        "SELECT * FROM design_gallery WHERE tailor_id = $1 ORDER BY created_at DESC"
    )
    .bind(tailor_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(items))
}

// ── Reviews ────────────────────────────────────────────────────────────────────

async fn list_reviews(
    State(state): State<AppState>,
    Path(tailor_id): Path<Uuid>,
) -> AppResult<Json<Vec<Review>>> {
    let reviews: Vec<Review> = sqlx::query_as(
        "SELECT * FROM reviews WHERE tailor_id = $1 ORDER BY created_at DESC"
    )
    .bind(tailor_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(reviews))
}

#[derive(Deserialize)]
struct PostReviewRequest {
    order_id: Uuid,
    rating: i16,
    comment: Option<String>,
}

async fn post_review(
    CustomerClaims(claims): CustomerClaims,
    State(state): State<AppState>,
    Path(tailor_id): Path<Uuid>,
    Json(p): Json<PostReviewRequest>,
) -> AppResult<Json<Review>> {
    if !(1..=5).contains(&p.rating) {
        return Err(AppError::BadRequest("rating must be between 1 and 5".into()));
    }

    // Verify the order belongs to this customer & tailor and is completed
    let order_ok: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM orders
            WHERE id = $1
              AND customer_id = $2
              AND tailor_id   = $3
              AND status IN ('completed', 'delivered')
         )"
    )
    .bind(p.order_id)
    .bind(claims.sub)
    .bind(tailor_id)
    .fetch_one(&state.db)
    .await?;

    if !order_ok {
        return Err(AppError::Forbidden(
            "you can only review a tailor after a completed order with them".into()
        ));
    }

    let review: Review = sqlx::query_as(
        "INSERT INTO reviews (order_id, customer_id, tailor_id, rating, comment)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (order_id, customer_id) DO UPDATE
           SET rating = EXCLUDED.rating, comment = EXCLUDED.comment
         RETURNING *"
    )
    .bind(p.order_id)
    .bind(claims.sub)
    .bind(tailor_id)
    .bind(p.rating)
    .bind(&p.comment)
    .fetch_one(&state.db)
    .await?;

    Ok(Json(review))
}

// ── My Tailors watchlist ───────────────────────────────────────────────────────

/// Returns saved tailors with full profile data
#[derive(Debug, Serialize)]
struct SavedTailorItem {
    saved_at: chrono::DateTime<chrono::Utc>,
    tailor: TailorProfile,
}

async fn list_my_tailors(
    CustomerClaims(claims): CustomerClaims,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<SavedTailorItem>>> {
    let rows = sqlx::query!(
        r#"
        SELECT
            mt.saved_at,
            u.id, u.role AS "role: crate::models::UserRole",
            u.full_name, u.email, u.phone, u.password_hash, u.brand_name,
            u.daily_capacity, u.created_by_tailor_id, u.must_change_password,
            u.address, u.city, u.latitude, u.longitude,
            u.business_description, u.categories,
            u.is_public, u.is_active, u.self_registered,
            u.created_at, u.updated_at,
            COALESCE(tr.avg_rating, 0.0)  AS "avg_rating!: f64",
            COALESCE(tr.review_count, 0)  AS "review_count!: i64"
        FROM my_tailors mt
        JOIN users u ON u.id = mt.tailor_id
        LEFT JOIN tailor_ratings tr ON tr.tailor_id = u.id
        WHERE mt.customer_id = $1
        ORDER BY mt.saved_at DESC
        "#,
        claims.sub,
    )
    .fetch_all(&state.db)
    .await?;

    let items: Vec<SavedTailorItem> = rows
        .into_iter()
        .map(|r| {
            let user = PublicUser {
                id: r.id,
                role: r.role,
                full_name: r.full_name,
                email: r.email,
                phone: r.phone,
                brand_name: r.brand_name,
                must_change_password: r.must_change_password,
                address: r.address,
                city: r.city,
                latitude: r.latitude,
                longitude: r.longitude,
                business_description: r.business_description,
                categories: r.categories,
                is_public: r.is_public,
                is_active: r.is_active,
            };
            SavedTailorItem {
                saved_at: r.saved_at,
                tailor: TailorProfile {
                    user,
                    avg_rating: Some(r.avg_rating).filter(|&v| v > 0.0),
                    review_count: r.review_count,
                },
            }
        })
        .collect();

    Ok(Json(items))
}

async fn save_tailor(
    CustomerClaims(claims): CustomerClaims,
    State(state): State<AppState>,
    Path(tailor_id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    // Verify target is an active tailor
    let ok: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM users WHERE id = $1 AND role = 'tailor' AND is_active = TRUE)"
    )
    .bind(tailor_id)
    .fetch_one(&state.db)
    .await?;
    if !ok {
        return Err(AppError::NotFound);
    }

    sqlx::query(
        "INSERT INTO my_tailors (customer_id, tailor_id) VALUES ($1, $2) ON CONFLICT DO NOTHING"
    )
    .bind(claims.sub)
    .bind(tailor_id)
    .execute(&state.db)
    .await?;

    Ok(Json(serde_json::json!({ "status": "saved" })))
}

async fn remove_tailor(
    CustomerClaims(claims): CustomerClaims,
    State(state): State<AppState>,
    Path(tailor_id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    sqlx::query(
        "DELETE FROM my_tailors WHERE customer_id = $1 AND tailor_id = $2"
    )
    .bind(claims.sub)
    .bind(tailor_id)
    .execute(&state.db)
    .await?;

    Ok(Json(serde_json::json!({ "status": "removed" })))
}
