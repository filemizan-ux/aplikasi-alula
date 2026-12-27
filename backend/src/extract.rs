//! Ambil teks dari file yang diunggah. File aslinya tidak disimpan.

use std::io::{Cursor, Read};
use std::time::Duration;

use tokio::sync::Semaphore;

use zip::ZipArchive;

use crate::error::{AppError, Result};
use crate::{ai, State};

/// Batas isi XML setelah dibuka, supaya file zip jebakan tidak menghabiskan memori.
const MAX_XML: u64 = 15 * 1024 * 1024;

/// Satu file diproses pada satu waktu, supaya memori server kecil tidak habis.
static READING: Semaphore = Semaphore::const_new(1);

fn unreadable() -> AppError {
    AppError::bad("File tidak bisa dibaca. Pastikan isinya tidak rusak atau terkunci.")
}

pub fn image_type(data: &[u8]) -> Option<&'static str> {
    if data.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else if data.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if data.len() > 12 && data.starts_with(b"RIFF") && &data[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

pub async fn text_from(state: &State, data: Vec<u8>) -> Result<String> {
    if let Some(mime) = image_type(&data) {
        return ai::read_image(state, mime, &data).await;
    }
    let is_pdf = data.starts_with(b"%PDF");
    if !is_pdf && !data.starts_with(b"PK") {
        return Err(AppError::bad(
            "Jenis file tidak didukung. Pakai PDF, DOCX, PPTX, JPG, PNG, atau WEBP.",
        ));
    }
    // Pembacaan file berat dijalankan terpisah; kegagalan di dalamnya tidak mematikan server.
    let turn = READING.acquire().await.map_err(|_| unreadable())?;
    let task = tokio::task::spawn_blocking(move || {
        let _turn = turn; // dilepas setelah selesai, walau permintaannya sudah kedaluwarsa
        if is_pdf { pdf(&data) } else { office(data) }
    });
    tokio::time::timeout(Duration::from_secs(45), task)
        .await
        .map_err(|_| AppError::bad("File terlalu rumit untuk dibaca"))?
        .map_err(|_| unreadable())?
}

fn pdf(data: &[u8]) -> Result<String> {
    pdf_extract::extract_text_from_mem(data).map_err(|_| unreadable())
}

/// DOCX dan PPTX adalah arsip zip berisi XML.
fn office(data: Vec<u8>) -> Result<String> {
    let mut archive = ZipArchive::new(Cursor::new(data)).map_err(|_| unreadable())?;
    let mut parts: Vec<String> = Vec::new();
    if archive.index_for_name("word/document.xml").is_some() {
        parts.push("word/document.xml".into());
    } else {
        let mut slides: Vec<(u32, String)> = archive
            .file_names()
            .filter_map(|name| {
                let number = name
                    .strip_prefix("ppt/slides/slide")?
                    .strip_suffix(".xml")?
                    .parse()
                    .ok()?;
                Some((number, name.to_string()))
            })
            .collect();
        slides.sort();
        parts.extend(slides.into_iter().map(|(_, name)| name));
    }
    if parts.is_empty() {
        return Err(AppError::bad("Hanya DOCX dan PPTX yang didukung"));
    }

    let mut text = String::new();
    let mut budget = MAX_XML;
    for name in parts {
        let file = archive.by_name(&name).map_err(|_| unreadable())?;
        let mut xml = String::new();
        let read = file
            .take(budget)
            .read_to_string(&mut xml)
            .map_err(|_| unreadable())?;
        budget -= read as u64;
        let document = roxmltree::Document::parse(&xml).map_err(|_| unreadable())?;
        for node in document.descendants().filter(|n| n.is_element()) {
            match node.tag_name().name() {
                "p" => text.push('\n'),
                "tab" | "br" => text.push(' '),
                "t" => text.push_str(node.text().unwrap_or("")),
                _ => {}
            }
        }
        text.push('\n');
    }
    Ok(text)
}

/// Rapikan spasi dan baris kosong berlebih.
pub fn tidy(text: &str) -> String {
    let mut out = String::new();
    for line in text.lines() {
        let line = line.split_whitespace().collect::<Vec<_>>().join(" ");
        if !line.is_empty() {
            out.push_str(&line);
            out.push('\n');
        }
    }
    out.trim().replace('\0', "")
}
