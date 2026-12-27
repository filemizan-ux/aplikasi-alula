-- Belajar Alula: skema database (PostgreSQL / Supabase)
-- Hanya backend Rust yang mengakses tabel ini. RLS aktif tanpa policy,
-- sehingga anon key Supabase tidak bisa membaca atau menulis apa pun.
-- Backend menjalankan file ini otomatis saat start, jadi aman diulang.

create table if not exists children (
  id          uuid primary key default gen_random_uuid(),
  nickname    text not null,
  avatar      text not null default '🦊',
  age_group   text not null check (age_group in ('5-7', '8-10', '11-13')),
  created_at  timestamptz not null default now()
);

create table if not exists materials (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  source_type  text not null check (source_type in ('text', 'txt', 'docx', 'xlsx', 'url')),
  source_ref   text,                -- nama file atau URL; file aslinya tidak disimpan
  source_text  text not null,       -- teks hasil ekstraksi
  age_group    text not null check (age_group in ('5-7', '8-10', '11-13')),
  summary      jsonb,               -- [{ "icon": "☀️", "text": "..." }]
  status       text not null default 'draft' check (status in ('draft', 'published')),
  created_at   timestamptz not null default now()
);

-- 0 = tanpa timer. Detik per soal pilihan ganda; essay mendapat 3 kali lipat.
alter table materials add column if not exists timer_seconds int not null default 0;

-- NULL = untuk semua anak; selain itu hanya anak yang terdaftar di sini.
alter table materials add column if not exists child_ids uuid[];

create table if not exists questions (
  id             uuid primary key default gen_random_uuid(),
  material_id    uuid not null references materials (id) on delete cascade,
  position       int  not null,
  kind           text not null check (kind in ('choice', 'essay')),
  prompt         text not null,
  options        jsonb,             -- pilihan ganda: ["Daun", "Akar", ...]
  correct_index  int,               -- pilihan ganda
  answer_guide   text,              -- essay: poin jawaban yang diharapkan
  explanation    text,              -- ditampilkan setelah menjawab
  unique (material_id, position),
  check (
    (kind = 'choice' and options is not null and correct_index is not null)
    or (kind = 'essay' and answer_guide is not null)
  )
);

-- Gambar ilustrasi rangkuman dan soal. Dikecilkan di ponsel sebelum diunggah.
create table if not exists images (
  id           uuid primary key default gen_random_uuid(),
  material_id  uuid not null references materials (id) on delete cascade,
  mime         text not null,
  data         bytea not null,
  created_at   timestamptz not null default now()
);
alter table questions add column if not exists image_id uuid references images (id) on delete set null;
create index if not exists images_material_idx on images (material_id);
alter table images enable row level security;

create table if not exists attempts (
  id           uuid primary key default gen_random_uuid(),
  child_id     uuid not null references children (id) on delete cascade,
  material_id  uuid not null references materials (id) on delete cascade,
  score        int check (score between 0 and 100),
  stars        int check (stars between 0 and 3),
  started_at   timestamptz not null default now(),
  finished_at  timestamptz
);

create table if not exists answers (
  id            uuid primary key default gen_random_uuid(),
  attempt_id    uuid not null references attempts (id) on delete cascade,
  question_id   uuid not null references questions (id) on delete cascade,
  choice_index  int,
  essay_text    text,
  score         int not null check (score between 0 and 100),
  feedback      text,
  answered_at   timestamptz not null default now(),
  unique (attempt_id, question_id)  -- satu soal dinilai sekali per percobaan
);

-- Pemakaian AI, untuk batas biaya bulanan
create table if not exists ai_usage (
  id             bigint generated always as identity primary key,
  purpose        text not null check (purpose in ('generate', 'grade')),
  input_tokens   int not null,
  output_tokens  int not null,
  created_at     timestamptz not null default now()
);

create index if not exists materials_status_idx on materials (status, created_at desc);
create index if not exists attempts_child_idx on attempts (child_id, material_id);
create index if not exists ai_usage_created_idx on ai_usage (created_at);

alter table children  enable row level security;
alter table materials enable row level security;
alter table questions enable row level security;
alter table attempts  enable row level security;
alter table answers   enable row level security;
alter table ai_usage  enable row level security;
