use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;

/// Kesalahan yang pesannya boleh dibaca pengguna.
#[derive(Debug)]
pub struct AppError(pub StatusCode, pub String);

pub type Result<T> = std::result::Result<T, AppError>;

impl AppError {
    pub fn bad(message: impl Into<String>) -> Self {
        AppError(StatusCode::BAD_REQUEST, message.into())
    }

    pub fn not_found() -> Self {
        AppError(StatusCode::NOT_FOUND, "Data tidak ditemukan".into())
    }

    /// Detail teknis hanya masuk log, tidak dikirim ke pengguna.
    fn internal(detail: impl std::fmt::Debug) -> Self {
        tracing::error!("{detail:?}");
        AppError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Ada gangguan di server. Coba lagi sebentar.".into(),
        )
    }
}

impl From<tokio_postgres::Error> for AppError {
    fn from(e: tokio_postgres::Error) -> Self {
        AppError::internal(e)
    }
}

impl From<deadpool_postgres::PoolError> for AppError {
    fn from(e: deadpool_postgres::PoolError) -> Self {
        AppError::internal(e)
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        (self.0, Json(serde_json::json!({ "error": self.1 }))).into_response()
    }
}
