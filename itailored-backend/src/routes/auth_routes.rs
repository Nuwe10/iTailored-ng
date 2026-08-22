use axum::{extract::State, routing::{get, post}, Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{
    auth::{self, Claims, Role},
    errors::{AppError, AppResult},
    models::{PublicUser, User, UserRole},
    AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/auth/tailor/signup",   post(tailor_signup))
        .route("/api/auth/customer/signup", post(customer_signup))
        .route("/api/auth/login",           post(login))
        .route("/api/auth/change-password", post(change_password))
        .route("/api/me",                   get(get_me))
        .route("/api/me/profile",           post(update_profile))
}

// ── Column list shared across queries ─────────────────────────────────────────
const USER_COLUMNS: &str =
    "id, role, full_name, email, phone, password_hash, brand_name, daily_capacity, \
     created_by_tailor_id, must_change_password, \
     address, city, latitude, longitude, business_description, categories, \
     is_public, is_active, self_registered, created_at, updated_at";

// ── Response type ─────────────────────────────────────────────────────────────

#[derive(Serialize)]
struct AuthResponse {
    token: String,
    user: PublicUser,
}

// ── Tailor signup ─────────────────────────────────────────────────────────────

#[derive(Deserialize)]
struct TailorSignup {
    full_name: String,
    email: String,
    password: String,
    brand_name: String,
    phone: Option<String>,
    #[serde(default = "default_capacity")]
    daily_capacity: i32,
    // Location
    address: Option<String>,
    city: Option<String>,
    latitude: Option<f64>,
    longitude: Option<f64>,
    // Business
    business_description: Option<String>,
    categories: Option<Vec<String>>,
}

fn default_capacity() -> i32 { 5 }

async fn tailor_signup(
    State(state): State<AppState>,
    Json(p): Json<TailorSignup>,
) -> AppResult<Json<AuthResponse>> {
    if p.password.len() < 6 {
        return Err(AppError::BadRequest("password must be at least 6 characters".into()));
    }
    check_email_free(&state, &p.email).await?;

    let password_hash = auth::hash_password(&p.password)?;

    let sql = format!(
        "INSERT INTO users
           (role, full_name, email, phone, password_hash, brand_name, daily_capacity,
            address, city, latitude, longitude, business_description, categories,
            self_registered, is_public, is_active)
         VALUES ('tailor', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, TRUE, TRUE, TRUE)
         RETURNING {USER_COLUMNS}"
    );
    let user: User = sqlx::query_as(&sql)
        .bind(&p.full_name)
        .bind(p.email.trim().to_lowercase())
        .bind(&p.phone)
        .bind(&password_hash)
        .bind(&p.brand_name)
        .bind(p.daily_capacity)
        .bind(&p.address)
        .bind(&p.city)
        .bind(p.latitude)
        .bind(p.longitude)
        .bind(&p.business_description)
        .bind(&p.categories)
        .fetch_one(&state.db)
        .await?;

    let token = auth::issue_token(user.id, Role::Tailor, &state.config.jwt_secret)?;
    Ok(Json(AuthResponse { token, user: user.into() }))
}

// ── Customer self-registration ────────────────────────────────────────────────

#[derive(Deserialize)]
struct CustomerSignup {
    full_name: String,
    email: String,
    password: String,
    phone: Option<String>,
}

async fn customer_signup(
    State(state): State<AppState>,
    Json(p): Json<CustomerSignup>,
) -> AppResult<Json<AuthResponse>> {
    if p.password.len() < 6 {
        return Err(AppError::BadRequest("password must be at least 6 characters".into()));
    }
    check_email_free(&state, &p.email).await?;

    let password_hash = auth::hash_password(&p.password)?;

    let sql = format!(
        "INSERT INTO users
           (role, full_name, email, phone, password_hash, self_registered, is_public, is_active)
         VALUES ('customer', $1, $2, $3, $4, TRUE, FALSE, TRUE)
         RETURNING {USER_COLUMNS}"
    );
    let user: User = sqlx::query_as(&sql)
        .bind(&p.full_name)
        .bind(p.email.trim().to_lowercase())
        .bind(&p.phone)
        .bind(&password_hash)
        .fetch_one(&state.db)
        .await?;

    let token = auth::issue_token(user.id, Role::Customer, &state.config.jwt_secret)?;
    Ok(Json(AuthResponse { token, user: user.into() }))
}

// ── Unified login ─────────────────────────────────────────────────────────────

#[derive(Deserialize)]
struct LoginRequest {
    email: String,
    password: String,
}

async fn login(
    State(state): State<AppState>,
    Json(p): Json<LoginRequest>,
) -> AppResult<Json<AuthResponse>> {
    let sql = format!("SELECT {USER_COLUMNS} FROM users WHERE LOWER(email) = LOWER($1)");
    let user: User = sqlx::query_as(&sql)
        .bind(p.email.trim())
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::Unauthorized)?;

    if !auth::verify_password(&p.password, &user.password_hash) {
        return Err(AppError::Unauthorized);
    }

    if !user.is_active {
        return Err(AppError::Forbidden("this account has been deactivated".into()));
    }

    let role = match user.role {
        UserRole::Tailor   => Role::Tailor,
        UserRole::Customer => Role::Customer,
        UserRole::Admin    => Role::Admin,
    };
    let token = auth::issue_token(user.id, role, &state.config.jwt_secret)?;
    Ok(Json(AuthResponse { token, user: user.into() }))
}

// ── Change password ───────────────────────────────────────────────────────────

#[derive(Deserialize)]
struct ChangePasswordRequest {
    current_password: String,
    new_password: String,
}

async fn change_password(
    claims: Claims,
    State(state): State<AppState>,
    Json(p): Json<ChangePasswordRequest>,
) -> AppResult<Json<serde_json::Value>> {
    if p.new_password.len() < 6 {
        return Err(AppError::BadRequest("new password must be at least 6 characters".into()));
    }
    let hash: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE id = $1")
        .bind(claims.sub)
        .fetch_one(&state.db)
        .await?;
    if !auth::verify_password(&p.current_password, &hash) {
        return Err(AppError::Unauthorized);
    }
    let new_hash = auth::hash_password(&p.new_password)?;
    sqlx::query(
        "UPDATE users SET password_hash = $1, must_change_password = FALSE, updated_at = now() WHERE id = $2",
    )
    .bind(&new_hash)
    .bind(claims.sub)
    .execute(&state.db)
    .await?;
    Ok(Json(json!({ "status": "password updated" })))
}

// ── GET /api/me ───────────────────────────────────────────────────────────────

async fn get_me(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<PublicUser>> {
    let sql = format!("SELECT {USER_COLUMNS} FROM users WHERE id = $1");
    let user: User = sqlx::query_as(&sql)
        .bind(claims.sub)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;
    Ok(Json(user.into()))
}

// ── POST /api/me/profile ──────────────────────────────────────────────────────

#[derive(Deserialize)]
struct UpdateProfileRequest {
    full_name: Option<String>,
    phone: Option<String>,
    brand_name: Option<String>,
    address: Option<String>,
    city: Option<String>,
    latitude: Option<f64>,
    longitude: Option<f64>,
    business_description: Option<String>,
    categories: Option<Vec<String>>,
    daily_capacity: Option<i32>,
}

async fn update_profile(
    claims: Claims,
    State(state): State<AppState>,
    Json(p): Json<UpdateProfileRequest>,
) -> AppResult<Json<PublicUser>> {
    let sql = format!(
        "UPDATE users SET
           full_name            = COALESCE($1, full_name),
           phone                = COALESCE($2, phone),
           brand_name           = COALESCE($3, brand_name),
           address              = COALESCE($4, address),
           city                 = COALESCE($5, city),
           latitude             = COALESCE($6, latitude),
           longitude            = COALESCE($7, longitude),
           business_description = COALESCE($8, business_description),
           categories           = COALESCE($9, categories),
           daily_capacity       = COALESCE($10, daily_capacity),
           updated_at           = now()
         WHERE id = $11
         RETURNING {USER_COLUMNS}"
    );
    let user: User = sqlx::query_as(&sql)
        .bind(p.full_name)
        .bind(p.phone)
        .bind(p.brand_name)
        .bind(p.address)
        .bind(p.city)
        .bind(p.latitude)
        .bind(p.longitude)
        .bind(p.business_description)
        .bind(p.categories)
        .bind(p.daily_capacity)
        .bind(claims.sub)
        .fetch_one(&state.db)
        .await?;
    Ok(Json(user.into()))
}

// ── helpers ───────────────────────────────────────────────────────────────────

async fn check_email_free(state: &AppState, email: &str) -> AppResult<()> {
    let existing: Option<uuid::Uuid> =
        sqlx::query_scalar("SELECT id FROM users WHERE LOWER(email) = LOWER($1)")
            .bind(email)
            .fetch_optional(&state.db)
            .await?;
    if existing.is_some() {
        return Err(AppError::Conflict("an account with this email already exists".into()));
    }
    Ok(())
}
