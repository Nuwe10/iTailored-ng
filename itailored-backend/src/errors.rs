use axum::{
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use serde_json::json;

#[derive(thiserror::Error, Debug)]
pub enum AppError {
    #[error("not found")]
    NotFound,
    #[error("unauthorized")]
    Unauthorized,
    #[error("forbidden: {0}")]
    Forbidden(String),
    #[error("bad request: {0}")]
    BadRequest(String),
    #[error("conflict: {0}")]
    Conflict(String),
    #[error("bad gateway: {0}")]
    BadGateway(String),
    #[error("internal server error: {0}")]
    InternalServerError(String),
    #[error("internal error")]
    Internal(#[from] anyhow::Error),
    #[error("database error")]
    Db(#[from] sqlx::Error),
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, message) = match &self {
            AppError::NotFound             => (StatusCode::NOT_FOUND, self.to_string()),
            AppError::Unauthorized         => (StatusCode::UNAUTHORIZED, self.to_string()),
            AppError::Forbidden(_)         => (StatusCode::FORBIDDEN, self.to_string()),
            AppError::BadRequest(_)        => (StatusCode::BAD_REQUEST, self.to_string()),
            AppError::Conflict(_)          => (StatusCode::CONFLICT, self.to_string()),
            AppError::BadGateway(_)        => (StatusCode::BAD_GATEWAY, self.to_string()),
            AppError::InternalServerError(_) => (StatusCode::INTERNAL_SERVER_ERROR, self.to_string()),
            AppError::Db(e) => {
                tracing::error!("db error: {e:?}");
                if let sqlx::Error::Database(ref db_err) = e {
                    if db_err.code().as_deref() == Some("23505") {
                        (
                            StatusCode::CONFLICT,
                            "An account with this email address already exists. Please use a different email.".to_string(),
                        )
                    } else {
                        (StatusCode::INTERNAL_SERVER_ERROR, "Database error occurred. Please try again.".to_string())
                    }
                } else {
                    (StatusCode::INTERNAL_SERVER_ERROR, "Database error occurred. Please try again.".to_string())
                }
            }
            AppError::Internal(e) => {
                tracing::error!("internal error: {e:?}");
                (StatusCode::INTERNAL_SERVER_ERROR, "internal error".to_string())
            }
        };
        (status, Json(json!({ "error": message }))).into_response()
    }
}

pub type AppResult<T> = Result<T, AppError>;
