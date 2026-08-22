use axum::{
    extract::{Path, State},
    routing::{get, patch, post},
    Json, Router,
};
use bigdecimal::BigDecimal;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    auth::{self, Claims, CustomerClaims, Role, TailorClaims},
    email,
    errors::{AppError, AppResult},
    logic,
    models::{
        MeasurementInput, Order, OrderProgressEntry, OrderStatus, OrderWithCustomer,
        ProductionStage, User, UserRole,
    },
    AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/orders/onboard",            post(onboard_order))
        .route("/api/orders",                    get(list_orders).post(create_order_self))
        .route("/api/orders/:id",                get(get_order))
        .route("/api/orders/:id/status",         patch(update_status))
        .route("/api/orders/:id/progress",       get(list_progress).post(add_progress))
        // Price negotiation
        .route("/api/orders/:id/set-price",      post(set_price))
        .route("/api/orders/:id/accept-price",   post(accept_price))
        .route("/api/orders/:id/reject-price",   post(reject_price))
        // Cash payment clearance
        .route("/api/orders/:id/clear-cash",     post(clear_cash_payment))
}

const USER_COLUMNS: &str = "id, role, full_name, email, phone, password_hash, brand_name, \
     daily_capacity, created_by_tailor_id, must_change_password, \
     address, city, latitude, longitude, business_description, categories, \
     is_public, is_active, self_registered, created_at, updated_at";

const ORDER_WITH_CUSTOMER: &str =
    "SELECT o.*, u.full_name AS customer_name
     FROM orders o JOIN users u ON u.id = o.customer_id";

async fn count_active_orders(state: &AppState, tailor_id: Uuid) -> AppResult<i64> {
    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM orders WHERE tailor_id = $1
         AND status IN ('pending', 'accepted', 'in_progress', 'price_set', 'payment_pending')",
    )
    .bind(tailor_id)
    .fetch_one(&state.db)
    .await?;
    Ok(count)
}

async fn notify(
    state: &AppState,
    user_id: Uuid,
    order_id: Option<Uuid>,
    title: &str,
    body: &str,
) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO notifications (user_id, order_id, title, body) VALUES ($1, $2, $3, $4)",
    )
    .bind(user_id)
    .bind(order_id)
    .bind(title)
    .bind(body)
    .execute(&state.db)
    .await?;
    Ok(())
}

// ── Tailor onboard ────────────────────────────────────────────────────────────

#[derive(Deserialize)]
struct OnboardOrderRequest {
    customer_full_name: String,
    customer_email: String,
    customer_phone: Option<String>,
    measurements: MeasurementInput,
    garment_type: String,
    design_notes: Option<String>,
    design_id: Option<Uuid>,
    price: Option<BigDecimal>,
}

#[derive(Serialize)]
struct OnboardOrderResponse {
    order: Order,
    customer_is_new: bool,
    generated_password: Option<String>,
}

async fn onboard_order(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
    Json(payload): Json<OnboardOrderRequest>,
) -> AppResult<Json<OnboardOrderResponse>> {
    let tailor_sql = format!("SELECT {USER_COLUMNS} FROM users WHERE id = $1");
    let tailor: User = sqlx::query_as(&tailor_sql)
        .bind(claims.sub)
        .fetch_one(&state.db)
        .await?;
    let brand_name = tailor.brand_name.clone().unwrap_or(tailor.full_name.clone());

    let customer_email = payload.customer_email.trim().to_lowercase();
    if customer_email.is_empty() {
        return Err(AppError::BadRequest("customer email is required".into()));
    }

    let existing_sql = format!("SELECT {USER_COLUMNS} FROM users WHERE LOWER(email) = $1");
    let existing_user: Option<User> = sqlx::query_as(&existing_sql)
        .bind(&customer_email)
        .fetch_optional(&state.db)
        .await?;

    let (customer, customer_is_new, generated_password) = if let Some(u) = existing_user {
        if u.role != UserRole::Customer {
            return Err(AppError::Conflict(format!(
                "An account with email '{}' already exists as a tailor. Please use a different email.",
                customer_email
            )));
        }
        (u, false, None)
    } else {
        let generated_password = auth::generate_customer_password(&brand_name);
        let password_hash = auth::hash_password(&generated_password)?;
        let insert_sql = format!(
            "INSERT INTO users (role, full_name, email, phone, password_hash, created_by_tailor_id, must_change_password)
             VALUES ('customer', $1, $2, $3, $4, $5, TRUE) RETURNING {USER_COLUMNS}"
        );
        let customer: User = sqlx::query_as(&insert_sql)
            .bind(&payload.customer_full_name)
            .bind(&customer_email)
            .bind(&payload.customer_phone)
            .bind(&password_hash)
            .bind(claims.sub)
            .fetch_one(&state.db)
            .await?;
        (customer, true, Some(generated_password))
    };

    let measurement: crate::models::Measurement = sqlx::query_as(
        "INSERT INTO measurements
            (customer_id, chest_cm, waist_cm, hip_cm, shoulder_cm,
             sleeve_length_cm, trouser_length_cm, neck_cm, notes, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *",
    )
    .bind(customer.id)
    .bind(&payload.measurements.chest_cm)
    .bind(&payload.measurements.waist_cm)
    .bind(&payload.measurements.hip_cm)
    .bind(&payload.measurements.shoulder_cm)
    .bind(&payload.measurements.sleeve_length_cm)
    .bind(&payload.measurements.trouser_length_cm)
    .bind(&payload.measurements.neck_cm)
    .bind(&payload.measurements.notes)
    .bind(claims.sub)
    .fetch_one(&state.db)
    .await?;

    let active_orders = count_active_orders(&state, claims.sub).await?;
    let predicted_date =
        logic::predict_delivery_date(&payload.garment_type, active_orders, tailor.daily_capacity);

    let order: Order = sqlx::query_as(
        "INSERT INTO orders (customer_id, tailor_id, measurement_id, design_id,
                             garment_type, design_notes, status, price, predicted_delivery_date)
         VALUES ($1, $2, $3, $4, $5, $6, 'accepted', $7, $8)
         RETURNING *",
    )
    .bind(customer.id)
    .bind(claims.sub)
    .bind(measurement.id)
    .bind(payload.design_id)
    .bind(&payload.garment_type)
    .bind(&payload.design_notes)
    .bind(&payload.price)
    .bind(predicted_date)
    .fetch_one(&state.db)
    .await?;

    sqlx::query(
        "INSERT INTO order_progress (order_id, stage, remarks)
         VALUES ($1, 'order_received', 'Order recorded by tailor')",
    )
    .bind(order.id)
    .execute(&state.db)
    .await?;

    let (subject, body) = email::customer_welcome_email(
        &customer.full_name,
        &brand_name,
        generated_password.as_deref().unwrap_or("(unchanged)"),
        &payload.garment_type,
        &predicted_date.to_string(),
    );
    email::send_email(&state.config, &customer.email, &subject, &body).await;

    notify(
        &state,
        customer.id,
        Some(order.id),
        "Order received",
        &format!(
            "Your {} order has been received. Estimated delivery: {}.",
            payload.garment_type, predicted_date
        ),
    )
    .await?;

    Ok(Json(OnboardOrderResponse { order, customer_is_new, generated_password }))
}

// ── Customer self-service order ───────────────────────────────────────────────

#[derive(Deserialize)]
struct SelfOrderRequest {
    tailor_id: Uuid,
    garment_type: String,
    design_notes: Option<String>,
    design_id: Option<Uuid>,
}

async fn create_order_self(
    CustomerClaims(claims): CustomerClaims,
    State(state): State<AppState>,
    Json(payload): Json<SelfOrderRequest>,
) -> AppResult<Json<Order>> {
    let customer_sql = format!("SELECT {USER_COLUMNS} FROM users WHERE id = $1");
    let customer: User = sqlx::query_as(&customer_sql)
        .bind(claims.sub)
        .fetch_one(&state.db)
        .await?;

    let tailor_sql = format!("SELECT {USER_COLUMNS} FROM users WHERE id = $1 AND role = 'tailor'");
    let tailor: User = sqlx::query_as(&tailor_sql)
        .bind(payload.tailor_id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| AppError::NotFound)?;

    let measurement: Option<crate::models::Measurement> = sqlx::query_as(
        "SELECT * FROM measurements WHERE customer_id = $1 ORDER BY updated_at DESC LIMIT 1",
    )
    .bind(claims.sub)
    .fetch_optional(&state.db)
    .await?;
    let measurement = measurement.ok_or_else(|| {
        AppError::BadRequest(
            "please save your body measurements before placing an order".into(),
        )
    })?;

    let active_orders = count_active_orders(&state, tailor.id).await?;
    let predicted_date =
        logic::predict_delivery_date(&payload.garment_type, active_orders, tailor.daily_capacity);

    let order: Order = sqlx::query_as(
        "INSERT INTO orders (customer_id, tailor_id, measurement_id, design_id,
                             garment_type, design_notes, status, predicted_delivery_date)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)
         RETURNING *",
    )
    .bind(claims.sub)
    .bind(tailor.id)
    .bind(measurement.id)
    .bind(payload.design_id)
    .bind(&payload.garment_type)
    .bind(&payload.design_notes)
    .bind(predicted_date)
    .fetch_one(&state.db)
    .await?;

    sqlx::query(
        "INSERT INTO order_progress (order_id, stage, remarks)
         VALUES ($1, 'order_received', 'Order placed by customer')",
    )
    .bind(order.id)
    .execute(&state.db)
    .await?;

    notify(
        &state,
        tailor.id,
        Some(order.id),
        "New order received",
        &format!(
            "{} placed a new order: {}.",
            customer.full_name, payload.garment_type
        ),
    )
    .await?;

    Ok(Json(order))
}

// ── List / detail / status / progress ────────────────────────────────────────

async fn list_orders(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<OrderWithCustomer>>> {
    let orders: Vec<OrderWithCustomer> = match claims.role {
        Role::Tailor => sqlx::query_as(&format!(
            "{ORDER_WITH_CUSTOMER} WHERE o.tailor_id = $1 ORDER BY o.placed_at DESC"
        ))
        .bind(claims.sub)
        .fetch_all(&state.db)
        .await?,
        Role::Customer => sqlx::query_as(&format!(
            "{ORDER_WITH_CUSTOMER} WHERE o.customer_id = $1 ORDER BY o.placed_at DESC"
        ))
        .bind(claims.sub)
        .fetch_all(&state.db)
        .await?,
        Role::Admin => sqlx::query_as(&format!(
            "{ORDER_WITH_CUSTOMER} ORDER BY o.placed_at DESC"
        ))
        .fetch_all(&state.db)
        .await?,
    };
    Ok(Json(orders))
}

async fn get_order(
    claims: Claims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<OrderWithCustomer>> {
    let order: OrderWithCustomer = sqlx::query_as(&format!(
        "{ORDER_WITH_CUSTOMER} WHERE o.id = $1"
    ))
    .bind(id)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;

    let allowed = match claims.role {
        Role::Tailor => order.tailor_id == claims.sub,
        Role::Customer => order.customer_id == claims.sub,
        Role::Admin => true,
    };
    if !allowed {
        return Err(AppError::Forbidden("you don't have access to this order".into()));
    }
    Ok(Json(order))
}

#[derive(Deserialize)]
struct UpdateStatusRequest {
    status: OrderStatus,
    price: Option<BigDecimal>,
}

async fn update_status(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateStatusRequest>,
) -> AppResult<Json<OrderWithCustomer>> {
    let existing: Order = sqlx::query_as("SELECT * FROM orders WHERE id = $1 AND tailor_id = $2")
        .bind(id)
        .bind(claims.sub)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;

    let accepted_at_clause = if matches!(payload.status, OrderStatus::Accepted)
        && existing.accepted_at.is_none()
    {
        "accepted_at = now(),"
    } else {
        ""
    };
    let completed_at_clause = if matches!(payload.status, OrderStatus::Completed | OrderStatus::Delivered) {
        "completed_at = now(),"
    } else {
        ""
    };

    if let Some(ref price) = payload.price {
        sqlx::query("UPDATE orders SET price = $1, updated_at = now() WHERE id = $2")
            .bind(price)
            .bind(id)
            .execute(&state.db)
            .await?;
    }

    let sql = format!(
        "UPDATE orders SET status = $1, {accepted_at_clause} {completed_at_clause} updated_at = now() WHERE id = $2"
    );
    sqlx::query(&sql)
        .bind(payload.status)
        .bind(id)
        .execute(&state.db)
        .await?;

    let order: OrderWithCustomer =
        sqlx::query_as(&format!("{ORDER_WITH_CUSTOMER} WHERE o.id = $1"))
            .bind(id)
            .fetch_one(&state.db)
            .await?;

    let notif_body = if matches!(order.status, OrderStatus::Accepted) {
        let date_str = order
            .predicted_delivery_date
            .map(|d| d.to_string())
            .unwrap_or_else(|| "TBD".to_string());
        let price_str = order
            .price
            .as_ref()
            .map(|p| format!(" Your total is ₦{}. Please open the app to make payment.", p))
            .unwrap_or_default();
        format!(
            "Your {} order has been accepted. Estimated delivery: {}.{}",
            order.garment_type, date_str, price_str
        )
    } else {
        format!(
            "Your {} order is now: {}.",
            order.garment_type,
            format!("{:?}", order.status).to_lowercase()
        )
    };

    notify(&state, order.customer_id, Some(order.id), "Order update", &notif_body).await?;
    Ok(Json(order))
}

async fn list_progress(
    claims: Claims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Vec<OrderProgressEntry>>> {
    let order: Order = sqlx::query_as("SELECT * FROM orders WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;
    let allowed = match claims.role {
        Role::Tailor => order.tailor_id == claims.sub,
        Role::Customer => order.customer_id == claims.sub,
        Role::Admin => true,
    };
    if !allowed {
        return Err(AppError::Forbidden("you don't have access to this order".into()));
    }
    let entries: Vec<OrderProgressEntry> = sqlx::query_as(
        "SELECT * FROM order_progress WHERE order_id = $1 ORDER BY created_at ASC",
    )
    .bind(id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(entries))
}

#[derive(Deserialize)]
struct AddProgressRequest {
    stage: ProductionStage,
    remarks: Option<String>,
}

async fn add_progress(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(payload): Json<AddProgressRequest>,
) -> AppResult<Json<OrderProgressEntry>> {
    let order: Order =
        sqlx::query_as("SELECT * FROM orders WHERE id = $1 AND tailor_id = $2")
            .bind(id)
            .bind(claims.sub)
            .fetch_optional(&state.db)
            .await?
            .ok_or(AppError::NotFound)?;

    let entry: OrderProgressEntry = sqlx::query_as(
        "INSERT INTO order_progress (order_id, stage, remarks) VALUES ($1, $2, $3) RETURNING *",
    )
    .bind(id)
    .bind(payload.stage)
    .bind(&payload.remarks)
    .fetch_one(&state.db)
    .await?;

    if matches!(payload.stage, ProductionStage::ReadyForPickup) {
        sqlx::query(
            "UPDATE orders SET status = 'ready', updated_at = now() WHERE id = $1",
        )
        .bind(id)
        .execute(&state.db)
        .await?;
    } else {
        sqlx::query(
            "UPDATE orders SET status = 'in_progress', updated_at = now()
             WHERE id = $1 AND status IN ('accepted', 'payment_pending')",
        )
        .bind(id)
        .execute(&state.db)
        .await?;
    }

    notify(
        &state,
        order.customer_id,
        Some(order.id),
        "Order progress updated",
        &format!(
            "Your {} order moved to: {:?}{}",
            order.garment_type,
            payload.stage,
            payload.remarks
                .as_deref()
                .map(|r| format!(" — {r}"))
                .unwrap_or_default()
        ),
    )
    .await?;

    Ok(Json(entry))
}

// ── Price negotiation ─────────────────────────────────────────────────────────

/// POST /api/orders/:id/set-price — tailor proposes a price
#[derive(Deserialize)]
struct SetPriceRequest {
    price: BigDecimal,
}

async fn set_price(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(p): Json<SetPriceRequest>,
) -> AppResult<Json<Order>> {
    let order: Order = sqlx::query_as("SELECT * FROM orders WHERE id = $1 AND tailor_id = $2")
        .bind(id)
        .bind(claims.sub)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;

    // Can set price when pending or after acceptance
    if matches!(order.status, OrderStatus::Completed | OrderStatus::Delivered | OrderStatus::Cancelled) {
        return Err(AppError::BadRequest("cannot set price on a closed order".into()));
    }

    let updated: Order = sqlx::query_as(
        "UPDATE orders SET proposed_price = $1, status = 'price_set', updated_at = now()
         WHERE id = $2 RETURNING *",
    )
    .bind(&p.price)
    .bind(id)
    .fetch_one(&state.db)
    .await?;

    notify(
        &state,
        order.customer_id,
        Some(order.id),
        "Price set for your order",
        &format!(
            "Your tailor has set a price of ₦{} for your {} order. Please accept or reject it.",
            p.price, order.garment_type
        ),
    )
    .await?;

    Ok(Json(updated))
}

/// POST /api/orders/:id/accept-price — customer accepts the proposed price
async fn accept_price(
    CustomerClaims(claims): CustomerClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Order>> {
    let order: Order = sqlx::query_as("SELECT * FROM orders WHERE id = $1 AND customer_id = $2")
        .bind(id)
        .bind(claims.sub)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;

    if !matches!(order.status, OrderStatus::PriceSet) {
        return Err(AppError::BadRequest("no proposed price to accept".into()));
    }

    let proposed = order
        .proposed_price
        .as_ref()
        .ok_or_else(|| AppError::Internal(anyhow::anyhow!("proposed_price missing")))?
        .clone();

    let updated: Order = sqlx::query_as(
        "UPDATE orders
         SET price = $1, proposed_price = NULL, status = 'payment_pending', updated_at = now()
         WHERE id = $2 RETURNING *",
    )
    .bind(&proposed)
    .bind(id)
    .fetch_one(&state.db)
    .await?;

    notify(
        &state,
        order.tailor_id,
        Some(order.id),
        "Customer accepted price",
        &format!(
            "Customer accepted ₦{} for the {} order. Awaiting payment.",
            proposed, order.garment_type
        ),
    )
    .await?;

    Ok(Json(updated))
}

/// POST /api/orders/:id/reject-price — customer rejects, order goes back to pending
async fn reject_price(
    CustomerClaims(claims): CustomerClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Order>> {
    let order: Order = sqlx::query_as("SELECT * FROM orders WHERE id = $1 AND customer_id = $2")
        .bind(id)
        .bind(claims.sub)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;

    if !matches!(order.status, OrderStatus::PriceSet) {
        return Err(AppError::BadRequest("no proposed price to reject".into()));
    }

    let updated: Order = sqlx::query_as(
        "UPDATE orders SET proposed_price = NULL, status = 'pending', updated_at = now()
         WHERE id = $1 RETURNING *",
    )
    .bind(id)
    .fetch_one(&state.db)
    .await?;

    notify(
        &state,
        order.tailor_id,
        Some(order.id),
        "Customer rejected price",
        &format!(
            "Customer rejected the proposed price for the {} order. Please propose a new price.",
            order.garment_type
        ),
    )
    .await?;

    Ok(Json(updated))
}

// ── Cash payment clearance ────────────────────────────────────────────────────

/// POST /api/orders/:id/clear-cash — tailor marks cash as received
async fn clear_cash_payment(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<serde_json::Value>> {
    let order: Order = sqlx::query_as("SELECT * FROM orders WHERE id = $1 AND tailor_id = $2")
        .bind(id)
        .bind(claims.sub)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::NotFound)?;

    let price = order.price.as_ref().ok_or_else(|| {
        AppError::BadRequest("order has no price set — cannot clear cash payment".into())
    })?;

    // Create a successful cash payment record
    sqlx::query(
        "INSERT INTO payments (order_id, amount, method, status, cleared_by_tailor, cleared_at)
         VALUES ($1, $2, 'cash', 'successful', TRUE, now())",
    )
    .bind(id)
    .bind(price)
    .execute(&state.db)
    .await?;

    // Move order to in_progress if it was payment_pending / accepted
    sqlx::query(
        "UPDATE orders SET status = 'in_progress', updated_at = now()
         WHERE id = $1 AND status IN ('payment_pending', 'accepted', 'price_set')",
    )
    .bind(id)
    .execute(&state.db)
    .await?;

    notify(
        &state,
        order.customer_id,
        Some(order.id),
        "Cash payment confirmed",
        &format!(
            "Your tailor confirmed cash payment of ₦{} for the {} order.",
            price, order.garment_type
        ),
    )
    .await?;

    Ok(serde_json::json!({ "status": "cash payment cleared" }).into())
}
