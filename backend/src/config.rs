use std::env;

use anyhow::{bail, Context, Result};

pub struct Config {
    pub database_url: String,
    /// Opsional: isi sertifikat CA (PEM) dari Supabase untuk verifikasi penuh.
    pub database_ca_cert: Option<String>,
    pub deepseek_api_key: String,
    pub deepseek_base_url: String,
    pub deepseek_model: String,
    pub family_code: String,
    pub parent_pin: String,
    pub token_secret: String,
    pub monthly_token_limit: i64,
    pub static_dir: String,
    pub port: u16,
}

fn required(name: &str) -> Result<String> {
    let value = env::var(name).unwrap_or_default().trim().to_string();
    if value.is_empty() {
        bail!("environment variable {name} belum diisi");
    }
    Ok(value)
}

fn optional(name: &str, default: &str) -> String {
    env::var(name)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| default.to_string())
}

impl Config {
    pub fn from_env() -> Result<Self> {
        let config = Config {
            database_url: required("DATABASE_URL")?,
            database_ca_cert: Some(optional("DATABASE_CA_CERT", "")).filter(|v| !v.is_empty()),
            deepseek_api_key: required("DEEPSEEK_API_KEY")?,
            deepseek_base_url: optional("DEEPSEEK_BASE_URL", "https://api.deepseek.com"),
            deepseek_model: optional("DEEPSEEK_MODEL", "deepseek-flash"),
            family_code: required("FAMILY_CODE")?,
            parent_pin: required("PARENT_PIN")?,
            token_secret: required("TOKEN_SECRET")?,
            monthly_token_limit: optional("AI_MONTHLY_TOKEN_LIMIT", "2000000")
                .parse()
                .context("AI_MONTHLY_TOKEN_LIMIT harus angka")?,
            static_dir: optional("STATIC_DIR", "../frontend/dist"),
            port: optional("PORT", "8080").parse().context("PORT harus angka")?,
        };
        if config.token_secret.len() < 32 {
            bail!("TOKEN_SECRET minimal 32 karakter");
        }
        if config.family_code.len() < 6 || config.parent_pin.len() < 6 {
            bail!("FAMILY_CODE dan PARENT_PIN minimal 6 karakter");
        }
        if config.family_code == config.parent_pin {
            bail!("PARENT_PIN harus berbeda dari FAMILY_CODE");
        }
        Ok(config)
    }
}
