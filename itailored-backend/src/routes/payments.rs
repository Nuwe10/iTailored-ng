use axum::{
    extract::{Path, Query, State},
    routing::{get, post},
    Json, Router,
};
use bigdecimal::{BigDecimal, ToPrimitive};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    auth::{Claims, Role, TailorClaims},
    errors::{AppError, AppResult},
    models::{MonthlyIncomeSummary, Order, Payment, PaymentStatus},
    paystack,
    AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        // Per-order payment list (tailor + customer)
        .route("/api/orders/:id/payments", get(list_payments))
        // Customer: initialise a Paystack payment for an order
        .route("/api/orders/:id/payments/initialize", post(initialize_payment))
        // Customer: verify (called after Paystack popup closes successfully)
        .route("/api/orders/:id/payments/verify", post(verify_payment))
        // Paystack webhook (no JWT — Paystack calls this directly)
        .route("/api/payments/webhook", post(paystack_webhook))
        // Tailor: monthly income report
        .route("/api/payments/report", get(income_report))
        // Expose the public key so the frontend can load the Paystack popup
        .route("/api/payments/pubkey", get(public_key))
}

// ── Helpers ────────────────────────────────────────────────────────────────────

async fn load_order_for_participant(
    state: &AppState,
    claims: &Claims,
    order_id: Uuid,
) -> AppResult<Order> {
    let order: Order = sqlx::query_as("SELECT * FROM orders WHERE id = $1")
        .bind(order_id)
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
    Ok(order)
}

// ── GET /api/orders/:id/payments ───────────────────────────────────────────────

async fn list_payments(
    claims: Claims,
    State(state): State<AppState>,
    Path(order_id): Path<Uuid>,
) -> AppResult<Json<Vec<Payment>>> {
    load_order_for_participant(&state, &claims, order_id).await?;
    let payments: Vec<Payment> = sqlx::query_as(
        "SELECT * FROM payments WHERE order_id = $1 ORDER BY created_at DESC",
    )
    .bind(order_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(payments))
}

// ── POST /api/orders/:id/payments/initialize ──────────────────────────────────
// Creates a pending payment row and asks Paystack to initialise a transaction.
// Returns the Paystack access_code (used by the popup) + our reference.

#[derive(Serialize)]
struct InitializeResponse {
    /// Paystack access_code — passed to PaystackPop.newTransaction({ key, email, accessCode })
    access_code: String,
    /// Our internal reference (also the Paystack reference)
    reference: String,
    /// The payment row we created (status = pending)
    payment: Payment,
}

async fn initialize_payment(
    claims: Claims,
    State(state): State<AppState>,
    Path(order_id): Path<Uuid>,
) -> AppResult<Json<InitializeResponse>> {
    if claims.role != Role::Customer {
        return Err(AppError::Forbidden("only customers can initiate payment".into()));
    }

    let order = load_order_for_participant(&state, &claims, order_id).await?;

    let price = order.price.as_ref().ok_or_else(|| {
        AppError::BadRequest("this order has no price set — ask your tailor to set a price first".into())
    })?;

    // Secret key must be configured
    if state.config.paystack_secret_key.is_empty() {
        return Err(AppError::InternalServerError(
            "Paystack is not configured on this server. Ask the tailor to add PAYSTACK_SECRET_KEY to the server environment.".into(),
        ));
    }

    // Lookup customer email
    let email: String =
        sqlx::query_scalar("SELECT email FROM users WHERE id = $1")
            .bind(claims.sub)
            .fetch_one(&state.db)
            .await?;

    // Amount in kobo (Paystack requires smallest currency unit)
    let amount_naira = price.to_f64().unwrap_or(0.0);
    let amount_kobo = (amount_naira * 100.0).round() as u64;

    // Generate a unique reference (will be our DB payment UUID)
    let payment_id = Uuid::new_v4();
    let reference = payment_id.simple().to_string(); // 32 hex chars, no dashes

    // Create pending payment row BEFORE hitting Paystack so we always have a record
    let payment: Payment = sqlx::query_as(
        "INSERT INTO payments (id, order_id, amount, method, status, transaction_ref, paystack_ref)
         VALUES ($1, $2, $3, 'paystack', 'pending', $4, $4)
         RETURNING *",
    )
    .bind(payment_id)
    .bind(order_id)
    .bind(price)
    .bind(&reference)
    .fetch_one(&state.db)
    .await?;

    // Ask Paystack to initialise
    let init_data = paystack::initialize_transaction(
        &state.config.paystack_secret_key,
        paystack::InitializeRequest {
            email,
            amount: amount_kobo,
            reference: reference.clone(),
            callback_url: None,
            metadata: Some(serde_json::json!({
                "order_id": order_id.to_string(),
                "payment_id": payment_id.to_string(),
            })),
        },
    )
    .await
    .map_err(|e| AppError::BadGateway(format!("Paystack error: {e}")))?;

    Ok(Json(InitializeResponse {
        access_code: init_data.access_code,
        reference: init_data.reference,
        payment,
    }))
}

// ── POST /api/orders/:id/payments/verify ──────────────────────────────────────
// Called by the frontend after the Paystack popup fires the success callback.
// We verify with Paystack's server, then flip the payment to successful / failed.

#[derive(Deserialize)]
struct VerifyRequest {
    reference: String,
}

async fn verify_payment(
    claims: Claims,
    State(state): State<AppState>,
    Path(order_id): Path<Uuid>,
    Json(payload): Json<VerifyRequest>,
) -> AppResult<Json<Payment>> {
    if claims.role != Role::Customer {
        return Err(AppError::Forbidden("only customers can verify payments".into()));
    }

    load_order_for_participant(&state, &claims, order_id).await?;

    // Find the pending payment by reference
    let payment: Payment = sqlx::query_as(
        "SELECT * FROM payments WHERE paystack_ref = $1 AND order_id = $2",
    )
    .bind(&payload.reference)
    .bind(order_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::NotFound)?;

    // Call Paystack to verify
    let verify_data = paystack::verify_transaction(
        &state.config.paystack_secret_key,
        &payload.reference,
    )
    .await
    .map_err(|e| AppError::BadGateway(format!("Paystack verify error: {e}")))?;

    let new_status = if verify_data.status == "success" {
        "successful"
    } else {
        "failed"
    };

    let updated: Payment = sqlx::query_as(
        "UPDATE payments
         SET status = $1::payment_status,
             payment_channel = $2
         WHERE id = $3
         RETURNING *",
    )
    .bind(new_status)
    .bind(&verify_data.channel)
    .bind(payment.id)
    .fetch_one(&state.db)
    .await?;

    // If payment successful, notify tailor
    if new_status == "successful" {
        let order: Order = sqlx::query_as("SELECT * FROM orders WHERE id = $1")
            .bind(order_id)
            .fetch_one(&state.db)
            .await?;

        sqlx::query(
            "INSERT INTO notifications (user_id, order_id, title, body) VALUES ($1, $2, $3, $4)",
        )
        .bind(order.tailor_id)
        .bind(order_id)
        .bind("Payment received")
        .bind(format!(
            "Payment of ₦{:.2} received for the {} order via {}.",
            updated.amount, order.garment_type, verify_data.channel
        ))
        .execute(&state.db)
        .await?;
    }

    Ok(Json(updated))
}

// ── POST /api/payments/webhook ────────────────────────────────────────────────
// Paystack calls this endpoint asynchronously after a transaction event.
// We verify the signature, then update the payment status.
// NOTE: In production Paystack signs the body with HMAC-SHA512 using your secret
// key.  We validate the signature here for security.

#[derive(Deserialize)]
struct WebhookBody {
    event: String,
    data: WebhookData,
}

#[derive(Deserialize)]
struct WebhookData {
    reference: String,
    status: String,    // "success" | "failed" | "abandoned"
    amount: u64,       // kobo
    channel: String,
}

async fn paystack_webhook(
    State(state): State<AppState>,
    headers: axum::http::HeaderMap,
    body: axum::body::Bytes,
) -> AppResult<axum::http::StatusCode> {
    // Verify HMAC-SHA512 signature
    // Paystack sends: X-Paystack-Signature: <hex digest>
    if !state.config.paystack_secret_key.is_empty() {
        use hmac::{Hmac, Mac};
        use sha2::Sha512;
        type HmacSha512 = Hmac<Sha512>;

        let sig_header = headers
            .get("x-paystack-signature")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");

        let mut mac = HmacSha512::new_from_slice(state.config.paystack_secret_key.as_bytes())
            .map_err(|_| AppError::InternalServerError("HMAC key error".into()))?;
        mac.update(&body);
        let expected = hex::encode(mac.finalize().into_bytes());

        if expected != sig_header {
            return Err(AppError::Forbidden("invalid webhook signature".into()));
        }
    }

    let event: WebhookBody = serde_json::from_slice(&body)
        .map_err(|_| AppError::BadRequest("invalid webhook body".into()))?;

    // We only care about charge.success and charge.failed
    if !["charge.success", "charge.failed"].contains(&event.event.as_str()) {
        return Ok(axum::http::StatusCode::OK);
    }

    let reference = &event.data.reference;
    let new_status = if event.data.status == "success" { "successful" } else { "failed" };

    // Look up the payment
    let maybe_payment: Option<Payment> =
        sqlx::query_as("SELECT * FROM payments WHERE paystack_ref = $1")
            .bind(reference)
            .fetch_optional(&state.db)
            .await?;

    if let Some(payment) = maybe_payment {
        // Idempotent: don't re-process already-resolved payments
        if matches!(payment.status, PaymentStatus::Pending) {
            sqlx::query(
                "UPDATE payments
                 SET status = $1::payment_status, payment_channel = $2
                 WHERE id = $3",
            )
            .bind(new_status)
            .bind(&event.data.channel)
            .bind(payment.id)
            .execute(&state.db)
            .await?;

            if new_status == "successful" {
                let order: Option<Order> =
                    sqlx::query_as("SELECT * FROM orders WHERE id = $1")
                        .bind(payment.order_id)
                        .fetch_optional(&state.db)
                        .await?;

                if let Some(order) = order {
                    let amount_naira = event.data.amount as f64 / 100.0;
                    sqlx::query(
                        "INSERT INTO notifications (user_id, order_id, title, body)
                         VALUES ($1, $2, $3, $4)",
                    )
                    .bind(order.tailor_id)
                    .bind(order.id)
                    .bind("Payment confirmed (webhook)")
                    .bind(format!(
                        "₦{:.2} confirmed for the {} order via {}.",
                        amount_naira, order.garment_type, event.data.channel
                    ))
                    .execute(&state.db)
                    .await?;
                }
            }
        }
    }

    Ok(axum::http::StatusCode::OK)
}

// ── GET /api/payments/report ───────────────────────────────────────────────────
// Tailor-only. Returns monthly income grouped by month for the past N months.

#[derive(Deserialize)]
struct ReportQuery {
    /// How many months of history to return (default 12)
    months: Option<i32>,
}

async fn income_report(
    TailorClaims(claims): TailorClaims,
    State(state): State<AppState>,
    Query(q): Query<ReportQuery>,
) -> AppResult<Json<Vec<MonthlyIncomeSummary>>> {
    let months = q.months.unwrap_or(12).max(1).min(36);

    // SQLx doesn't support runtime-selected row types for aggregates easily,
    // so we use query! with explicit column types.
    let rows = sqlx::query!(
        r#"
        SELECT
            TO_CHAR(DATE_TRUNC('month', p.created_at), 'YYYY-MM') AS "month!",
            COALESCE(SUM(p.amount), 0)                             AS "total_income!: BigDecimal",
            COUNT(p.id)                                            AS "payment_count!: i64",
            COUNT(DISTINCT p.order_id)                             AS "order_count!: i64"
        FROM payments p
        JOIN orders   o ON o.id = p.order_id
        WHERE o.tailor_id = $1
          AND p.status = 'successful'
          AND p.created_at >= DATE_TRUNC('month', now()) - ($2::int - 1) * INTERVAL '1 month'
        GROUP BY DATE_TRUNC('month', p.created_at)
        ORDER BY DATE_TRUNC('month', p.created_at) DESC
        "#,
        claims.sub,
        months,
    )
    .fetch_all(&state.db)
    .await?;

    let summaries: Vec<MonthlyIncomeSummary> = rows
        .into_iter()
        .map(|r| MonthlyIncomeSummary {
            month: r.month,
            total_income: r.total_income,
            payment_count: r.payment_count,
            order_count: r.order_count,
        })
        .collect();

    Ok(Json(summaries))
}

// ── GET /api/payments/pubkey ───────────────────────────────────────────────────
// Returns the Paystack public key so the frontend can load the popup.

#[derive(Serialize)]
struct PubKeyResponse {
    public_key: String,
}

async fn public_key(
    _claims: Claims,
    State(state): State<AppState>,
) -> Json<PubKeyResponse> {
    Json(PubKeyResponse {
        public_key: state.config.paystack_public_key.clone(),
    })
}
