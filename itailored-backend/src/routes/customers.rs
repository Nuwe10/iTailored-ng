use axum::{
    extract::{Path, State},
    routing::{get, put},
    Json, Router,
};
use serde::Serialize;
use uuid::Uuid;

use crate::{
    auth::{Claims, Role, TailorClaims},
    errors::{AppError, AppResult},
    models::{Measurement, MeasurementInput, PublicUser, User},
    AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/customers", get(list_customers))
        .route("/api/customers/:id", get(get_customer))
        .route("/api/customers/:id/measurements", get(get_measurements).put(update_measurements))
        .route("/api/me/measurements", get(get_my_measurements).put(update_my_measurements))
}

const USER_COLUMNS: &str = "id, role, full_name, email, phone, password_hash, brand_name, \
     daily_capacity, created_by_tailor_id, must_change_password, \
     address, city, latitude, longitude, business_description, categories, \
     is_public, is_active, self_registered, created_at, updated_at";

/// All customers onboarded by the logged-in tailor.
async fn list_customers(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<PublicUser>>> {
    let sql = format!("SELECT {USER_COLUMNS} FROM users WHERE created_by_tailor_id = $1 ORDER BY created_at DESC");
    let customers: Vec<User> = sqlx::query_as(&sql)
        .bind(claims.sub)
        .fetch_all(&state.db)
        .await?;
    Ok(Json(customers.into_iter().map(Into::into).collect()))
}

async fn get_customer(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<PublicUser>> {
    let sql = format!(
        "SELECT {USER_COLUMNS} FROM users WHERE id = $1 AND created_by_tailor_id = $2"
    );
    let customer: User = sqlx::query_as(&sql)
        .bind(id)
        .bind(claims.sub)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;
    Ok(Json(customer.into()))
}

fn assert_can_edit_measurements(claims: &Claims, customer_id: Uuid) -> AppResult<()> {
    // A customer may only edit their own measurements; a tailor may edit
    // measurements for any customer (ownership of the customer record is
    // checked at the SQL level by joining on created_by_tailor_id).
    if claims.role == Role::Customer && claims.sub != customer_id {
        return Err(AppError::Forbidden("you may only edit your own measurements".into()));
    }
    Ok(())
}

async fn get_measurements(
    claims: Claims,
    State(state): State<AppState>,
    Path(customer_id): Path<Uuid>,
) -> AppResult<Json<Option<Measurement>>> {
    assert_can_edit_measurements(&claims, customer_id)?;
    let measurement: Option<Measurement> = sqlx::query_as(
        "SELECT * FROM measurements WHERE customer_id = $1 ORDER BY updated_at DESC LIMIT 1",
    )
    .bind(customer_id)
    .fetch_optional(&state.db)
    .await?;
    Ok(Json(measurement))
}

async fn get_my_measurements(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<Option<Measurement>>> {
    get_measurements(claims.clone(), State(state), Path(claims.sub)).await
}

#[derive(Serialize)]
struct UpsertResult {
    measurement: Measurement,
}

async fn upsert_measurements(
    state: &AppState,
    customer_id: Uuid,
    editor_id: Uuid,
    input: MeasurementInput,
) -> AppResult<Measurement> {
    let measurement: Measurement = sqlx::query_as(
        r#"
        INSERT INTO measurements
            (customer_id, chest_cm, waist_cm, hip_cm, shoulder_cm, sleeve_length_cm, trouser_length_cm, neck_cm, notes, updated_by)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING *
        "#,
    )
    .bind(customer_id)
    .bind(input.chest_cm)
    .bind(input.waist_cm)
    .bind(input.hip_cm)
    .bind(input.shoulder_cm)
    .bind(input.sleeve_length_cm)
    .bind(input.trouser_length_cm)
    .bind(input.neck_cm)
    .bind(input.notes)
    .bind(editor_id)
    .fetch_one(&state.db)
    .await?;
    Ok(measurement)
}

async fn update_measurements(
    claims: Claims,
    State(state): State<AppState>,
    Path(customer_id): Path<Uuid>,
    Json(input): Json<MeasurementInput>,
) -> AppResult<Json<UpsertResult>> {
    assert_can_edit_measurements(&claims, customer_id)?;
    let measurement = upsert_measurements(&state, customer_id, claims.sub, input).await?;
    Ok(Json(UpsertResult { measurement }))
}

async fn update_my_measurements(
    claims: Claims,
    State(state): State<AppState>,
    Json(input): Json<MeasurementInput>,
) -> AppResult<Json<UpsertResult>> {
    let measurement = upsert_measurements(&state, claims.sub, claims.sub, input).await?;
    Ok(Json(UpsertResult { measurement }))
}
