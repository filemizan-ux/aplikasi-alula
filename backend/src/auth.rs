use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use axum::extract::FromRequestParts;
use axum::http::{header, request::Parts, StatusCode};
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};

use crate::error::{AppError, Result};
use crate::State;

const CHILD_TTL: u64 = 180 * 24 * 3600;
const PARENT_TTL: u64 = 2 * 3600;
const MAX_FAILURES: usize = 10;
const WINDOW: Duration = Duration::from_secs(15 * 60);

/// Pembatas percobaan salah, terpisah untuk kode keluarga dan PIN.
#[derive(Default)]
pub struct Limiter {
    family: Mutex<Vec<Instant>>,
    pin: Mutex<Vec<Instant>>,
}

impl Limiter {
    fn check(&self, parent: bool, correct: bool) -> Result<()> {
        let list = if parent { &self.pin } else { &self.family };
        let mut list = list.lock().unwrap_or_else(|e| e.into_inner());
        list.retain(|t| t.elapsed() < WINDOW);
        if list.len() >= MAX_FAILURES {
            return Err(AppError(
                StatusCode::TOO_MANY_REQUESTS,
                "Terlalu banyak percobaan salah. Tunggu 15 menit.".into(),
            ));
        }
        if !correct {
            list.push(Instant::now());
            let what = if parent { "PIN" } else { "Kode keluarga" };
            return Err(AppError(StatusCode::FORBIDDEN, format!("{what} salah")));
        }
        Ok(())
    }
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn mac(state: &State, payload: &str) -> Hmac<Sha256> {
    // Mengganti FAMILY_CODE atau PARENT_PIN otomatis membatalkan token lama.
    let secret = if payload.starts_with("parent.") {
        &state.config.parent_pin
    } else {
        &state.config.family_code
    };
    let mut mac = Hmac::<Sha256>::new_from_slice(state.config.token_secret.as_bytes())
        .expect("HMAC menerima kunci berapa pun");
    mac.update(payload.as_bytes());
    mac.update(secret.as_bytes());
    mac
}

pub fn login(state: &State, parent: bool, code: &str) -> Result<String> {
    let expected = if parent {
        &state.config.parent_pin
    } else {
        &state.config.family_code
    };
    let correct = Sha256::digest(code.trim().as_bytes()) == Sha256::digest(expected.as_bytes());
    state.limiter.check(parent, correct)?;

    let (role, ttl) = if parent {
        ("parent", PARENT_TTL)
    } else {
        ("child", CHILD_TTL)
    };
    let payload = format!("{role}.{}", now() + ttl);
    let signature: String = mac(state, &payload)
        .finalize()
        .into_bytes()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    Ok(format!("{payload}.{signature}"))
}

/// `Some(true)` untuk token orang tua, `Some(false)` untuk token perangkat anak.
fn verify(state: &State, token: &str) -> Option<bool> {
    let (payload, signature) = token.rsplit_once('.')?;
    let (role, expiry) = payload.split_once('.')?;
    if expiry.parse::<u64>().ok()? < now() || signature.len() != 64 {
        return None;
    }
    let bytes = (0..32)
        .map(|i| u8::from_str_radix(signature.get(i * 2..i * 2 + 2)?, 16).ok())
        .collect::<Option<Vec<u8>>>()?;
    mac(state, payload).verify_slice(&bytes).ok()?;
    Some(role == "parent")
}

/// Sudah masuk (anak atau orang tua).
pub struct Session {
    pub parent: bool,
}

/// Wajib orang tua.
pub struct Parent;

impl FromRequestParts<State> for Session {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &State) -> Result<Self> {
        parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "))
            .and_then(|token| verify(state, token))
            .map(|parent| Session { parent })
            .ok_or_else(|| AppError(StatusCode::UNAUTHORIZED, "Silakan masuk lagi".into()))
    }
}

impl FromRequestParts<State> for Parent {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &State) -> Result<Self> {
        if Session::from_request_parts(parts, state).await?.parent {
            Ok(Parent)
        } else {
            Err(AppError(StatusCode::FORBIDDEN, "Khusus orang tua".into()))
        }
    }
}
