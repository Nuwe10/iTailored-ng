use axum::{
    extract::{Multipart, Path, State},
    routing::get,
    Json, Router,
};
use uuid::Uuid;

use crate::{
    auth::{Claims, Role},
    errors::{AppError, AppResult},
    models::{MessageEntry, Order},
    AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/orders/:id/messages",       get(list_messages).post(send_message))
        .route("/api/orders/:id/messages/voice", axum::routing::post(send_voice_note))
}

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

async fn list_messages(
    claims: Claims,
    State(state): State<AppState>,
    Path(order_id): Path<Uuid>,
) -> AppResult<Json<Vec<MessageEntry>>> {
    load_order_for_participant(&state, &claims, order_id).await?;
    let messages: Vec<MessageEntry> = sqlx::query_as(
        "SELECT * FROM messages WHERE order_id = $1 ORDER BY created_at ASC",
    )
    .bind(order_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(messages))
}

#[derive(serde::Deserialize)]
struct SendMessageRequest {
    body: String,
}

async fn send_message(
    claims: Claims,
    State(state): State<AppState>,
    Path(order_id): Path<Uuid>,
    Json(payload): Json<SendMessageRequest>,
) -> AppResult<Json<MessageEntry>> {
    if payload.body.trim().is_empty() {
        return Err(AppError::BadRequest("message body cannot be empty".into()));
    }
    let order = load_order_for_participant(&state, &claims, order_id).await?;

    let message: MessageEntry = sqlx::query_as(
        "INSERT INTO messages (order_id, sender_id, body) VALUES ($1, $2, $3) RETURNING *",
    )
    .bind(order_id)
    .bind(claims.sub)
    .bind(&payload.body)
    .fetch_one(&state.db)
    .await?;

    let recipient_id = if claims.role == Role::Tailor {
        order.customer_id
    } else {
        order.tailor_id
    };
    sqlx::query(
        "INSERT INTO notifications (user_id, order_id, title, body) VALUES ($1, $2, $3, $4)",
    )
    .bind(recipient_id)
    .bind(order_id)
    .bind("New message")
    .bind(format!("New message about your {} order.", order.garment_type))
    .execute(&state.db)
    .await?;

    Ok(Json(message))
}

/// POST /api/orders/:id/messages/voice — upload an audio file as a voice note message.
/// Accepts multipart/form-data with a field named "audio".
async fn send_voice_note(
    claims: Claims,
    State(state): State<AppState>,
    Path(order_id): Path<Uuid>,
    mut multipart: Multipart,
) -> AppResult<Json<MessageEntry>> {
    let order = load_order_for_participant(&state, &claims, order_id).await?;

    let mut voice_url: Option<String> = None;

    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError::BadRequest(format!("invalid upload: {e}")))?
    {
        let name = field.name().unwrap_or("").to_string();
        if name == "audio" {
            let file_name = field.file_name().unwrap_or("voice.webm").to_string();
            let ext = file_name.rsplit('.').next().unwrap_or("webm");
            let saved_name = format!("{}.{}", Uuid::new_v4(), ext);

            // Store voice notes in a separate folder
            std::fs::create_dir_all("uploads/voice").ok();
            let path = format!("uploads/voice/{saved_name}");

            let bytes = field
                .bytes()
                .await
                .map_err(|e| AppError::BadRequest(format!("invalid audio data: {e}")))?;
            tokio::fs::write(&path, &bytes)
                .await
                .map_err(|e| AppError::Internal(anyhow::anyhow!("failed to save voice note: {e}")))?;

            voice_url = Some(format!("/uploads/voice/{saved_name}"));
            break;
        }
    }

    let voice_url = voice_url.ok_or(AppError::BadRequest("audio field is required".into()))?;

    let message: MessageEntry = sqlx::query_as(
        "INSERT INTO messages (order_id, sender_id, body, voice_url)
         VALUES ($1, $2, '[Voice note]', $3) RETURNING *",
    )
    .bind(order_id)
    .bind(claims.sub)
    .bind(&voice_url)
    .fetch_one(&state.db)
    .await?;

    let recipient_id = if claims.role == Role::Tailor {
        order.customer_id
    } else {
        order.tailor_id
    };
    sqlx::query(
        "INSERT INTO notifications (user_id, order_id, title, body) VALUES ($1, $2, $3, $4)",
    )
    .bind(recipient_id)
    .bind(order_id)
    .bind("New voice note")
    .bind(format!("New voice note about your {} order.", order.garment_type))
    .execute(&state.db)
    .await?;

    Ok(Json(message))
}
