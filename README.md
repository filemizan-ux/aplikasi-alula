# Belajar Alula

Aplikasi belajar untuk anak: orang tua memasukkan materi, AI membuat rangkuman dan quiz, orang tua memeriksanya, lalu anak belajar.

- `frontend/` React + Vite + TypeScript
- `backend/` Rust (Axum), juga menyajikan hasil build frontend
- `supabase/schema.sql` tabel database, dijalankan otomatis saat backend start
- `docs/` rancangan dan mockup

## Deploy di Render

Buat (atau pakai) **Web Service** dari repo ini dengan **Runtime/Language: Docker** dan Instance Type **Free**. Health Check Path: `/api/health`.

Isi Environment:

| Nama | Isi |
|---|---|
| `DATABASE_URL` | connection string transaction pooler Supabase |
| `DEEPSEEK_API_KEY` | API key DeepSeek |
| `FAMILY_CODE` | kode untuk membuka aplikasi, minimal 6 karakter |
| `PARENT_PIN` | PIN menu orang tua, minimal 6 karakter, beda dari kode keluarga |
| `TOKEN_SECRET` | teks acak minimal 32 karakter |

Karakter khusus pada password database harus di-encode, lihat `.env.example`.

Membuat `TOKEN_SECRET` di PowerShell:

```powershell
-join ((48..57 + 65..90 + 97..122) * 2 | Get-Random -Count 48 | ForEach-Object { [char]$_ })
```

## Menjalankan di komputer

Isi environment variable seperti di atas, lalu:

```powershell
cd frontend; npm ci; npm run build
```

```powershell
cd backend; cargo run
```

Buka http://localhost:8080.
