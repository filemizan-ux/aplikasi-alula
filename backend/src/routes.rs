use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, Path, Query, State as AxumState};
use axum::http::header;
use axum::response::IntoResponse;
use axum::routing::{get, post, put};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio_postgres::types::Type;
use uuid::Uuid;

use crate::auth::{self, Parent, Session};
use crate::error::{AppError, Result};
use crate::{ai, extract, State};

const MAX_TEXT: usize = 30_000;
const MAX_FILE: usize = 20 * 1024 * 1024;
/// Gambar ilustrasi sudah dikecilkan di ponsel, jadi jauh di bawah batas ini.
const MAX_IMAGE: usize = 2 * 1024 * 1024;
const MAX_IMAGES: i64 = 60;
const AGE_GROUPS: [&str; 3] = ["5-7", "8-10", "11-13"];

type Reply = Result<Json<Value>>;

pub fn router() -> Router<State> {
    Router::new()
        .route("/health", get(|| async { "ok" }))
        .route("/login", post(login))
        .route("/children", get(list_children).post(add_child))
        .route("/children/{id}", put(update_child).delete(remove_child))
        .route("/materials", get(list_materials).post(create_material))
        .route(
            "/materials/{id}",
            get(get_material).put(update_material).delete(remove_material),
        )
        .route("/materials/{id}/status", post(set_status))
        .route("/materials/{id}/timer", post(set_timer))
        .route("/materials/{id}/children", post(set_audience))
        .route("/extract", post(extract_text).layer(DefaultBodyLimit::max(MAX_FILE)))
        .route(
            "/materials/{id}/images",
            post(add_image).layer(DefaultBodyLimit::max(MAX_IMAGE)),
        )
        .route("/images/{id}", get(get_image))
        .route("/history", get(history))
        .route("/history/{id}", get(history_detail))
        .route("/attempts", post(start_attempt))
        .route("/attempts/{id}/answers", post(answer))
        .route("/attempts/{id}/finish", post(finish))
        .fallback(|| async { AppError::not_found() })
}

fn ok() -> Reply {
    Ok(Json(json!({ "ok": true })))
}

fn text(value: &str, label: &str, max: usize) -> Result<String> {
    let value = value.trim();
    if value.is_empty() {
        return Err(AppError::bad(format!("{label} belum diisi")));
    }
    if value.chars().count() > max {
        return Err(AppError::bad(format!("{label} maksimal {max} karakter")));
    }
    // PostgreSQL menolak karakter NUL.
    Ok(value.replace('\0', ""))
}

fn age_group(value: &str) -> Result<&str> {
    if AGE_GROUPS.contains(&value) {
        Ok(value)
    } else {
        Err(AppError::bad("Kelompok umur tidak dikenal"))
    }
}

/* ---------- masuk ---------- */

#[derive(Deserialize)]
struct Login {
    kind: String,
    code: String,
}

async fn login(AxumState(state): AxumState<State>, Json(body): Json<Login>) -> Reply {
    let token = auth::login(&state, body.kind == "parent", &body.code)?;
    Ok(Json(json!({ "token": token })))
}

/* ---------- anak ---------- */

async fn list_children(_: Session, AxumState(state): AxumState<State>) -> Reply {
    let rows = state
        .db
        .client()
        .await?
        .query_typed(
            "select c.id, c.nickname, c.avatar, c.age_group,
                    coalesce((select sum(best) from (
                        select max(stars) as best from attempts a
                        where a.child_id = c.id group by a.material_id) s), 0)::int
             from children c order by c.created_at",
            &[],
        )
        .await?;
    let children: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "id": r.get::<_, Uuid>(0),
                "nickname": r.get::<_, String>(1),
                "avatar": r.get::<_, String>(2),
                "age_group": r.get::<_, String>(3),
                "stars": r.get::<_, i32>(4),
            })
        })
        .collect();
    Ok(Json(json!(children)))
}

#[derive(Deserialize)]
struct NewChild {
    nickname: String,
    avatar: String,
    age_group: String,
}

async fn add_child(
    _: Parent,
    AxumState(state): AxumState<State>,
    Json(body): Json<NewChild>,
) -> Reply {
    let nickname = text(&body.nickname, "Nama panggilan", 30)?;
    let avatar = text(&body.avatar, "Gambar", 8)?;
    let age = age_group(&body.age_group)?;
    let rows = state
        .db
        .client()
        .await?
        .query_typed(
            "insert into children (nickname, avatar, age_group) values ($1, $2, $3) returning id",
            &[
                (&nickname, Type::TEXT),
                (&avatar, Type::TEXT),
                (&age, Type::TEXT),
            ],
        )
        .await?;
    Ok(Json(json!({ "id": rows[0].get::<_, Uuid>(0) })))
}

async fn update_child(
    _: Parent,
    AxumState(state): AxumState<State>,
    Path(id): Path<Uuid>,
    Json(body): Json<NewChild>,
) -> Reply {
    let nickname = text(&body.nickname, "Nama panggilan", 30)?;
    let avatar = text(&body.avatar, "Gambar", 8)?;
    let age = age_group(&body.age_group)?;
    let rows = state
        .db
        .client()
        .await?
        .query_typed(
            "update children set nickname = $2, avatar = $3, age_group = $4
             where id = $1 returning id",
            &[
                (&id, Type::UUID),
                (&nickname, Type::TEXT),
                (&avatar, Type::TEXT),
                (&age, Type::TEXT),
            ],
        )
        .await?;
    if rows.is_empty() {
        return Err(AppError::not_found());
    }
    ok()
}

async fn remove_child(
    _: Parent,
    AxumState(state): AxumState<State>,
    Path(id): Path<Uuid>,
) -> Reply {
    state
        .db
        .client()
        .await?
        .query_typed("delete from children where id = $1", &[(&id, Type::UUID)])
        .await?;
    ok()
}

/* ---------- materi ---------- */

#[derive(Deserialize)]
struct ListQuery {
    child_id: Option<Uuid>,
}

async fn list_materials(
    session: Session,
    AxumState(state): AxumState<State>,
    Query(query): Query<ListQuery>,
) -> Reply {
    let rows = state
        .db
        .client()
        .await?
        .query_typed(
            "select m.id, m.title, m.status, m.age_group,
                    coalesce(jsonb_array_length(m.summary), 0) > 0,
                    (select count(*) from questions q where q.material_id = m.id)::int,
                    (select max(a.stars) from attempts a
                     where a.material_id = m.id and a.child_id = $1 and a.finished_at is not null),
                    m.child_ids
             from materials m
             where $2 or (m.status = 'published' and (m.child_ids is null or $1 = any(m.child_ids)))
             order by m.created_at desc",
            &[(&query.child_id, Type::UUID), (&session.parent, Type::BOOL)],
        )
        .await?;
    let materials: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "id": r.get::<_, Uuid>(0),
                "title": r.get::<_, String>(1),
                "status": r.get::<_, String>(2),
                "age_group": r.get::<_, String>(3),
                "has_summary": r.get::<_, bool>(4),
                "question_count": r.get::<_, i32>(5),
                "stars": r.get::<_, Option<i32>>(6),
                "child_ids": r.get::<_, Option<Vec<Uuid>>>(7),
            })
        })
        .collect();
    Ok(Json(json!(materials)))
}

async fn get_material(
    session: Session,
    AxumState(state): AxumState<State>,
    Path(id): Path<Uuid>,
    Query(query): Query<ListQuery>,
) -> Reply {
    let client = state.db.client().await?;
    let rows = client
        .query_typed(
            "select title, status, age_group, summary, timer_seconds, child_ids from materials
             where id = $1 and ($2 or (status = 'published'
                   and (child_ids is null or $3 = any(child_ids))))",
            &[
                (&id, Type::UUID),
                (&session.parent, Type::BOOL),
                (&query.child_id, Type::UUID),
            ],
        )
        .await?;
    let material = rows.first().ok_or_else(AppError::not_found)?;
    let questions: Vec<Value> = client
        .query_typed(
            "select id, kind, prompt, options, correct_index, answer_guide, explanation, image_id
             from questions where material_id = $1 order by position",
            &[(&id, Type::UUID)],
        )
        .await?
        .iter()
        .map(|r| {
            let mut q = json!({
                "id": r.get::<_, Uuid>(0),
                "kind": r.get::<_, String>(1),
                "prompt": r.get::<_, String>(2),
                "options": r.get::<_, Option<Value>>(3),
                "image_id": r.get::<_, Option<Uuid>>(7),
            });
            // Kunci jawaban tidak dikirim ke perangkat anak.
            if session.parent {
                q["correct_index"] = json!(r.get::<_, Option<i32>>(4));
                q["answer_guide"] = json!(r.get::<_, Option<String>>(5));
                q["explanation"] = json!(r.get::<_, Option<String>>(6));
            }
            q
        })
        .collect();
    Ok(Json(json!({
        "id": id,
        "title": material.get::<_, String>(0),
        "status": material.get::<_, String>(1),
        "age_group": material.get::<_, String>(2),
        "summary": material.get::<_, Option<Value>>(3).unwrap_or_else(|| json!([])),
        "questions": questions,
        "timer_seconds": material.get::<_, i32>(4),
        "child_ids": material.get::<_, Option<Vec<Uuid>>>(5),
    })))
}

/// Teks dari file dikirim balik agar orang tua bisa memeriksanya dulu.
async fn extract_text(_: Parent, AxumState(state): AxumState<State>, body: Bytes) -> Reply {
    let text = extract::tidy(&extract::text_from(&state, body.to_vec()).await?);
    if text.chars().count() < 20 {
        return Err(AppError::bad(
            "Tidak ada teks yang terbaca. Bila ini hasil scan, unggah sebagai foto (JPG atau PNG).",
        ));
    }
    let truncated = text.chars().count() > MAX_TEXT;
    let text: String = text.chars().take(MAX_TEXT).collect();
    Ok(Json(json!({ "text": text, "truncated": truncated })))
}

#[derive(Deserialize)]
struct NewMaterial {
    title: String,
    text: String,
    age_group: String,
    summary: bool,
    choice: u8,
    essay: u8,
    child_ids: Option<Vec<Uuid>>,
}

/// Daftar kosong berarti tidak ada anak yang dipilih, jadi ditolak.
fn audience(child_ids: &Option<Vec<Uuid>>) -> Result<()> {
    match child_ids {
        Some(list) if list.is_empty() || list.len() > 50 => {
            Err(AppError::bad("Pilih anak yang mendapat materi ini"))
        }
        _ => Ok(()),
    }
}

/// Acak urutan pilihan supaya jawaban benar tidak selalu di posisi yang sama.
fn shuffle(options: &mut [String], correct: usize) -> usize {
    let random = Uuid::new_v4().into_bytes();
    let mut correct = correct;
    for i in (1..options.len()).rev() {
        let j = random[i % 6] as usize % (i + 1);
        options.swap(i, j);
        if correct == i {
            correct = j;
        } else if correct == j {
            correct = i;
        }
    }
    correct
}

struct Question {
    kind: &'static str,
    prompt: String,
    options: Option<Value>,
    correct_index: Option<i32>,
    answer_guide: Option<String>,
    explanation: String,
}

/// Buang soal dari AI yang bentuknya tidak lengkap.
fn clean(draft: ai::Draft) -> Option<Question> {
    let prompt = draft.prompt.trim().to_string();
    if prompt.is_empty() {
        return None;
    }
    let explanation = draft.explanation.unwrap_or_default();
    match draft.kind.as_str() {
        "choice" => {
            let mut options = draft.options?;
            let correct = usize::try_from(draft.correct_index?).ok()?;
            if !(2..=4).contains(&options.len()) || correct >= options.len() {
                return None;
            }
            let correct = shuffle(&mut options, correct);
            Some(Question {
                kind: "choice",
                prompt,
                options: Some(json!(options)),
                correct_index: Some(correct as i32),
                answer_guide: None,
                explanation,
            })
        }
        "essay" => Some(Question {
            kind: "essay",
            prompt,
            options: None,
            correct_index: None,
            answer_guide: Some(draft.answer_guide.filter(|g| !g.trim().is_empty())?),
            explanation,
        }),
        _ => None,
    }
}

async fn create_material(
    _: Parent,
    AxumState(state): AxumState<State>,
    Json(body): Json<NewMaterial>,
) -> Reply {
    let title = text(&body.title, "Judul", 80)?;
    let source = text(&body.text, "Materi", MAX_TEXT)?;
    let age = age_group(&body.age_group)?;
    audience(&body.child_ids)?;
    let choice = body.choice.min(10);
    // Umur 5-7 hanya pilihan ganda.
    let essay = if age == "5-7" { 0 } else { body.essay.min(5) };
    if !body.summary && choice == 0 && essay == 0 {
        return Err(AppError::bad("Pilih rangkuman atau soal"));
    }

    let generated = ai::generate(
        &state,
        ai::Request {
            text: &source,
            age_group: age,
            summary: body.summary,
            choice,
            essay,
        },
    )
    .await?;

    let summary: Vec<Value> = generated
        .summary
        .into_iter()
        .filter(|c| body.summary && !c.text.trim().is_empty())
        .map(|c| json!({ "icon": c.icon, "text": c.text }))
        .collect();
    let (mut choices, mut essays) = (0, 0);
    let questions: Vec<Question> = generated
        .questions
        .into_iter()
        .filter_map(clean)
        .filter(|q| {
            let (count, max) = if q.kind == "choice" {
                (&mut choices, choice)
            } else {
                (&mut essays, essay)
            };
            *count += 1;
            *count <= max
        })
        .collect();
    if summary.is_empty() && questions.is_empty() {
        return Err(AppError::bad(
            "AI tidak menghasilkan apa pun dari materi ini. Coba tambah isinya.",
        ));
    }

    let mut client = state.db.client().await?;
    let tx = client.transaction().await?;
    let summary = Value::Array(summary);
    let id: Uuid = tx
        .query_typed(
            "insert into materials (title, source_type, source_text, age_group, summary, child_ids)
             values ($1, 'text', $2, $3, $4, $5) returning id",
            &[
                (&title, Type::TEXT),
                (&source, Type::TEXT),
                (&age, Type::TEXT),
                (&summary, Type::JSONB),
                (&body.child_ids, Type::UUID_ARRAY),
            ],
        )
        .await?[0]
        .get(0);
    for (position, q) in questions.iter().enumerate() {
        tx.query_typed(
            "insert into questions
             (material_id, position, kind, prompt, options, correct_index, answer_guide, explanation)
             values ($1, $2, $3, $4, $5, $6, $7, $8)",
            &[
                (&id, Type::UUID),
                (&(position as i32), Type::INT4),
                (&q.kind, Type::TEXT),
                (&q.prompt, Type::TEXT),
                (&q.options, Type::JSONB),
                (&q.correct_index, Type::INT4),
                (&q.answer_guide, Type::TEXT),
                (&q.explanation, Type::TEXT),
            ],
        )
        .await?;
    }
    tx.commit().await?;
    Ok(Json(json!({ "id": id })))
}

#[derive(Deserialize)]
struct Chunk {
    icon: String,
    text: String,
    image: Option<Uuid>,
}

#[derive(Deserialize)]
struct EditedQuestion {
    id: Uuid,
    prompt: String,
    options: Option<Vec<String>>,
    correct_index: Option<i32>,
    answer_guide: Option<String>,
    explanation: Option<String>,
    image_id: Option<Uuid>,
}

#[derive(Deserialize)]
struct Edited {
    title: String,
    summary: Vec<Chunk>,
    questions: Vec<EditedQuestion>,
}

/// Perbaikan oleh orang tua, hanya untuk draf. Soal yang tidak dikirim akan dihapus.
async fn update_material(
    _: Parent,
    AxumState(state): AxumState<State>,
    Path(id): Path<Uuid>,
    Json(body): Json<Edited>,
) -> Reply {
    let title = text(&body.title, "Judul", 80)?;
    let mut summary = Vec::new();
    for chunk in &body.summary {
        let mut saved = json!({ "icon": chunk.icon, "text": text(&chunk.text, "Rangkuman", 600)? });
        if let Some(image) = chunk.image {
            saved["image"] = json!(image);
        }
        summary.push(saved);
    }
    let mut images: Vec<Uuid> = body
        .summary
        .iter()
        .filter_map(|c| c.image)
        .chain(body.questions.iter().filter_map(|q| q.image_id))
        .collect();
    images.sort();
    images.dedup();

    let mut client = state.db.client().await?;
    let tx = client.transaction().await?;
    let updated = tx
        .query_typed(
            "update materials set title = $2, summary = $3
             where id = $1 and status = 'draft' returning id",
            &[
                (&id, Type::UUID),
                (&title, Type::TEXT),
                (&Value::Array(summary), Type::JSONB),
            ],
        )
        .await?;
    if updated.is_empty() {
        return Err(AppError::bad("Hanya draf yang bisa diubah"));
    }

    // Hanya gambar milik materi ini yang boleh dipakai.
    let found: i64 = tx
        .query_typed(
            "select count(*) from images where material_id = $1 and id = any($2)",
            &[(&id, Type::UUID), (&images, Type::UUID_ARRAY)],
        )
        .await?[0]
        .get(0);
    if found != images.len() as i64 {
        return Err(AppError::bad("Gambar tidak ditemukan. Unggah ulang gambarnya."));
    }

    let kept: Vec<Uuid> = body.questions.iter().map(|q| q.id).collect();
    tx.query_typed(
        "delete from questions where material_id = $1 and not (id = any($2))",
        &[(&id, Type::UUID), (&kept, Type::UUID_ARRAY)],
    )
    .await?;

    for q in &body.questions {
        let prompt = text(&q.prompt, "Pertanyaan", 500)?;
        let options = match &q.options {
            Some(list) => {
                let mut cleaned = Vec::new();
                for option in list {
                    cleaned.push(text(option, "Pilihan jawaban", 200)?);
                }
                let valid = q
                    .correct_index
                    .is_some_and(|i| i >= 0 && (i as usize) < cleaned.len());
                if !(2..=4).contains(&cleaned.len()) || !valid {
                    return Err(AppError::bad("Pilihan jawaban tidak lengkap"));
                }
                Some(json!(cleaned))
            }
            None => None,
        };
        let guide = match &options {
            Some(_) => None,
            None => Some(text(
                q.answer_guide.as_deref().unwrap_or(""),
                "Poin jawaban essay",
                1000,
            )?),
        };
        let correct = options.as_ref().and(q.correct_index);
        let explanation = q.explanation.clone().unwrap_or_default();
        tx.query_typed(
            "update questions set prompt = $3, options = $4, correct_index = $5,
                    answer_guide = $6, explanation = $7, image_id = $8
             where id = $1 and material_id = $2
               and (kind = 'choice') = ($4 is not null)",
            &[
                (&q.id, Type::UUID),
                (&id, Type::UUID),
                (&prompt, Type::TEXT),
                (&options, Type::JSONB),
                (&correct, Type::INT4),
                (&guide, Type::TEXT),
                (&explanation, Type::TEXT),
                (&q.image_id, Type::UUID),
            ],
        )
        .await?;
    }
    // Gambar yang sudah tidak dipakai ikut dibuang.
    tx.query_typed(
        "delete from images where material_id = $1 and not (id = any($2))",
        &[(&id, Type::UUID), (&images, Type::UUID_ARRAY)],
    )
    .await?;
    tx.commit().await?;
    ok()
}

/* ---------- gambar ilustrasi ---------- */

async fn add_image(
    _: Parent,
    AxumState(state): AxumState<State>,
    Path(material_id): Path<Uuid>,
    body: Bytes,
) -> Reply {
    let mime = extract::image_type(&body)
        .ok_or_else(|| AppError::bad("Pakai gambar JPG, PNG, atau WEBP"))?;
    let data = body.to_vec();
    let rows = state
        .db
        .client()
        .await?
        .query_typed(
            "insert into images (material_id, mime, data)
             select m.id, $2, $3 from materials m
             where m.id = $1 and m.status = 'draft'
               and (select count(*) from images i where i.material_id = m.id) < $4
             returning id",
            &[
                (&material_id, Type::UUID),
                (&mime, Type::TEXT),
                (&data, Type::BYTEA),
                (&MAX_IMAGES, Type::INT8),
            ],
        )
        .await?;
    let row = rows.first().ok_or_else(|| {
        AppError::bad("Gambar hanya bisa ditambah ke draf, paling banyak 60 per materi")
    })?;
    Ok(Json(json!({ "id": row.get::<_, Uuid>(0) })))
}

async fn get_image(
    _: Session,
    AxumState(state): AxumState<State>,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse> {
    let rows = state
        .db
        .client()
        .await?
        .query_typed("select mime, data from images where id = $1", &[(&id, Type::UUID)])
        .await?;
    let row = rows.first().ok_or_else(AppError::not_found)?;
    Ok((
        [
            (header::CONTENT_TYPE, row.get::<_, String>(0)),
            (header::CACHE_CONTROL, "private, max-age=31536000, immutable".to_string()),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff".to_string()),
        ],
        row.get::<_, Vec<u8>>(1),
    ))
}

#[derive(Deserialize)]
struct Status {
    status: String,
}

async fn set_status(
    _: Parent,
    AxumState(state): AxumState<State>,
    Path(id): Path<Uuid>,
    Json(body): Json<Status>,
) -> Reply {
    if body.status != "draft" && body.status != "published" {
        return Err(AppError::bad("Status tidak dikenal"));
    }
    let rows = state
        .db
        .client()
        .await?
        .query_typed(
            "update materials set status = $2 where id = $1 returning id",
            &[(&id, Type::UUID), (&body.status, Type::TEXT)],
        )
        .await?;
    if rows.is_empty() {
        return Err(AppError::not_found());
    }
    ok()
}

#[derive(Deserialize)]
struct Timer {
    seconds: i32,
}

async fn set_timer(
    _: Parent,
    AxumState(state): AxumState<State>,
    Path(id): Path<Uuid>,
    Json(body): Json<Timer>,
) -> Reply {
    if ![0, 15, 30, 60, 120].contains(&body.seconds) {
        return Err(AppError::bad("Pilihan timer tidak dikenal"));
    }
    let rows = state
        .db
        .client()
        .await?
        .query_typed(
            "update materials set timer_seconds = $2 where id = $1 returning id",
            &[(&id, Type::UUID), (&body.seconds, Type::INT4)],
        )
        .await?;
    if rows.is_empty() {
        return Err(AppError::not_found());
    }
    ok()
}

#[derive(Deserialize)]
struct Audience {
    child_ids: Option<Vec<Uuid>>,
}

async fn set_audience(
    _: Parent,
    AxumState(state): AxumState<State>,
    Path(id): Path<Uuid>,
    Json(body): Json<Audience>,
) -> Reply {
    audience(&body.child_ids)?;
    let rows = state
        .db
        .client()
        .await?
        .query_typed(
            "update materials set child_ids = $2 where id = $1 returning id",
            &[(&id, Type::UUID), (&body.child_ids, Type::UUID_ARRAY)],
        )
        .await?;
    if rows.is_empty() {
        return Err(AppError::not_found());
    }
    ok()
}

async fn remove_material(
    _: Parent,
    AxumState(state): AxumState<State>,
    Path(id): Path<Uuid>,
) -> Reply {
    state
        .db
        .client()
        .await?
        .query_typed("delete from materials where id = $1", &[(&id, Type::UUID)])
        .await?;
    ok()
}

/* ---------- quiz ---------- */

#[derive(Deserialize)]
struct NewAttempt {
    child_id: Uuid,
    material_id: Uuid,
}

async fn start_attempt(
    _: Session,
    AxumState(state): AxumState<State>,
    Json(body): Json<NewAttempt>,
) -> Reply {
    let rows = state
        .db
        .client()
        .await?
        .query_typed(
            "insert into attempts (child_id, material_id)
             select c.id, m.id from children c, materials m
             where c.id = $1 and m.id = $2 and m.status = 'published'
               and (m.child_ids is null or c.id = any(m.child_ids))
             returning id",
            &[(&body.child_id, Type::UUID), (&body.material_id, Type::UUID)],
        )
        .await?;
    let row = rows.first().ok_or_else(AppError::not_found)?;
    Ok(Json(json!({ "id": row.get::<_, Uuid>(0) })))
}

#[derive(Deserialize)]
struct Answer {
    question_id: Uuid,
    choice_index: Option<i32>,
    essay_text: Option<String>,
    /// Waktu habis: soal boleh dikirim tanpa jawaban.
    #[serde(default)]
    timed_out: bool,
}

async fn answer(
    _: Session,
    AxumState(state): AxumState<State>,
    Path(attempt_id): Path<Uuid>,
    Json(body): Json<Answer>,
) -> Reply {
    // Koneksi dilepas dulu sebelum memanggil AI yang bisa lama.
    let row = {
        let client = state.db.client().await?;
        let rows = client
            .query_typed(
                "select q.kind, q.prompt, q.correct_index, q.answer_guide, q.explanation,
                        m.age_group, x.score, x.feedback
                 from attempts a
                 join materials m on m.id = a.material_id
                 join questions q on q.material_id = m.id and q.id = $2
                 left join answers x on x.attempt_id = a.id and x.question_id = q.id
                 where a.id = $1 and a.finished_at is null",
                &[(&attempt_id, Type::UUID), (&body.question_id, Type::UUID)],
            )
            .await?;
        rows.into_iter().next().ok_or_else(AppError::not_found)?
    };

    let kind: String = row.get(0);
    let correct_index: Option<i32> = row.get(2);
    let explanation: Option<String> = row.get(4);
    let reply = |score: i32, feedback: Option<String>| {
        Ok(Json(json!({
            "score": score,
            "feedback": feedback,
            "correct_index": correct_index,
            "explanation": explanation,
        })))
    };

    // Sudah pernah dijawab: kembalikan nilai lama, tidak dinilai ulang.
    if let Some(score) = row.get::<_, Option<i32>>(6) {
        return reply(score, row.get(7));
    }

    let unanswered = body.timed_out
        && if kind == "choice" {
            body.choice_index.is_none()
        } else {
            body.essay_text.as_deref().unwrap_or("").trim().is_empty()
        };

    let (score, feedback, choice, essay) = if unanswered {
        (0, Some("Waktu habis".to_string()), None, None)
    } else if kind == "choice" {
        let choice = body
            .choice_index
            .ok_or_else(|| AppError::bad("Pilih satu jawaban"))?;
        let score = if Some(choice) == correct_index { 100 } else { 0 };
        (score, None, Some(choice), None)
    } else {
        let essay = text(body.essay_text.as_deref().unwrap_or(""), "Jawaban", 1000)?;
        let grade = ai::grade(
            &state,
            &row.get::<_, String>(5),
            &row.get::<_, String>(1),
            &row.get::<_, Option<String>>(3).unwrap_or_default(),
            &essay,
        )
        .await?;
        let score = grade.score.round().clamp(0.0, 100.0) as i32;
        (score, Some(grade.feedback), None, Some(essay))
    };

    state
        .db
        .client()
        .await?
        .query_typed(
            "insert into answers (attempt_id, question_id, choice_index, essay_text, score, feedback)
             values ($1, $2, $3, $4, $5, $6)
             on conflict (attempt_id, question_id) do nothing",
            &[
                (&attempt_id, Type::UUID),
                (&body.question_id, Type::UUID),
                (&choice, Type::INT4),
                (&essay, Type::TEXT),
                (&score, Type::INT4),
                (&feedback, Type::TEXT),
            ],
        )
        .await?;
    reply(score, feedback)
}

async fn finish(
    _: Session,
    AxumState(state): AxumState<State>,
    Path(attempt_id): Path<Uuid>,
) -> Reply {
    let client = state.db.client().await?;
    let rows = client
        .query_typed(
            "select count(q.id)::int, count(x.id)::int,
                    coalesce(round(avg(x.score)), 0)::int,
                    (count(*) filter (where x.score >= 60))::int
             from attempts a
             join questions q on q.material_id = a.material_id
             left join answers x on x.attempt_id = a.id and x.question_id = q.id
             where a.id = $1",
            &[(&attempt_id, Type::UUID)],
        )
        .await?;
    let total: i32 = rows[0].get(0);
    let answered: i32 = rows[0].get(1);
    let score: i32 = rows[0].get(2);
    let correct: i32 = rows[0].get(3);
    if total == 0 || answered < total {
        return Err(AppError::bad("Masih ada soal yang belum dijawab"));
    }
    let stars: i32 = match score {
        80.. => 3,
        50.. => 2,
        1.. => 1,
        _ => 0,
    };
    client
        .query_typed(
            "update attempts set score = $2, stars = $3, finished_at = now() where id = $1",
            &[
                (&attempt_id, Type::UUID),
                (&score, Type::INT4),
                (&stars, Type::INT4),
            ],
        )
        .await?;
    Ok(Json(
        json!({ "score": score, "stars": stars, "correct": correct, "total": total }),
    ))
}

/* ---------- riwayat (orang tua) ---------- */

async fn history(_: Parent, AxumState(state): AxumState<State>) -> Reply {
    let rows = state
        .db
        .client()
        .await?
        .query_typed(
            "select a.id, c.nickname, c.avatar, m.title, a.score, a.stars,
                    extract(epoch from a.started_at)::bigint,
                    extract(epoch from a.finished_at - a.started_at)::int,
                    count(x.id)::int,
                    (select count(*) from questions q where q.material_id = m.id)::int
             from attempts a
             join children c on c.id = a.child_id
             join materials m on m.id = a.material_id
             join answers x on x.attempt_id = a.id
             group by a.id, c.id, m.id
             order by a.started_at desc
             limit 100",
            &[],
        )
        .await?;
    let list: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "id": r.get::<_, Uuid>(0),
                "nickname": r.get::<_, String>(1),
                "avatar": r.get::<_, String>(2),
                "title": r.get::<_, String>(3),
                "score": r.get::<_, Option<i32>>(4),
                "stars": r.get::<_, Option<i32>>(5),
                "started_at": r.get::<_, i64>(6),
                "duration": r.get::<_, Option<i32>>(7),
                "answered": r.get::<_, i32>(8),
                "total": r.get::<_, i32>(9),
            })
        })
        .collect();
    Ok(Json(json!(list)))
}

async fn history_detail(
    _: Parent,
    AxumState(state): AxumState<State>,
    Path(id): Path<Uuid>,
) -> Reply {
    let rows = state
        .db
        .client()
        .await?
        .query_typed(
            "select q.prompt, q.kind, q.options, q.correct_index, q.answer_guide,
                    x.choice_index, x.essay_text, x.score, x.feedback
             from attempts a
             join questions q on q.material_id = a.material_id
             left join answers x on x.attempt_id = a.id and x.question_id = q.id
             where a.id = $1
             order by q.position",
            &[(&id, Type::UUID)],
        )
        .await?;
    let list: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "prompt": r.get::<_, String>(0),
                "kind": r.get::<_, String>(1),
                "options": r.get::<_, Option<Value>>(2),
                "correct_index": r.get::<_, Option<i32>>(3),
                "answer_guide": r.get::<_, Option<String>>(4),
                "choice_index": r.get::<_, Option<i32>>(5),
                "essay_text": r.get::<_, Option<String>>(6),
                "score": r.get::<_, Option<i32>>(7),
                "feedback": r.get::<_, Option<String>>(8),
            })
        })
        .collect();
    Ok(Json(json!(list)))
}
