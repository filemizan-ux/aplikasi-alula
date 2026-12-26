# Rancangan Belajar Alula

Gambar layar ada di [mockup.html](mockup.html), skema database di [schema.sql](../supabase/schema.sql).

## Susunan

```
Ponsel / tablet
      │
      ▼
Satu Render Web Service (Docker):
Rust + Axum ──► menyajikan hasil build React + Vite
      │ /api    ──► DeepSeek (model: deepseek-flash)
      │
      ▼
Supabase PostgreSQL
```

Frontend tidak pernah bicara langsung ke DeepSeek atau Supabase. Semua kunci rahasia hanya ada di backend.

## Alur

1. Orang tua memasukkan materi (ketik, file, atau link) dan memilih umur.
2. Backend mengambil teksnya, lalu meminta DeepSeek membuat rangkuman dan soal dalam format JSON.
3. Hasilnya disimpan sebagai draf. Orang tua memeriksa, memperbaiki, lalu menerbitkan.
4. Anak membaca rangkuman dan mengerjakan quiz.
5. Pilihan ganda dinilai backend (tanpa biaya AI). Essay dinilai DeepSeek.

## Keamanan

- **Kode keluarga:** dimasukkan sekali per perangkat. Tanpa ini, tidak ada yang bisa membuka aplikasi.
- **PIN orang tua:** untuk menambah, mengubah, dan menerbitkan materi.
- Keduanya disimpan sebagai environment variable. Percobaan salah dibatasi agar tidak bisa ditebak terus-menerus.
- Login menghasilkan token yang dikirim lewat header `Authorization`.
- Jawaban benar tidak dikirim ke perangkat anak sebelum soal dijawab.
- Nama anak tidak pernah dikirim ke DeepSeek.
- Ada batas pemakaian AI per bulan.
- Fitur link hanya boleh membuka alamat publik, tidak boleh alamat internal server.

## API

| Method | Alamat | Untuk | Kegunaan |
|---|---|---|---|
| POST | `/api/login` | semua | kode keluarga atau PIN |
| GET | `/api/children` | semua | daftar profil |
| POST | `/api/children` | ortu | tambah profil |
| GET | `/api/materials` | semua | daftar materi (anak hanya yang terbit) |
| GET | `/api/materials/:id` | semua | rangkuman dan soal |
| POST | `/api/materials` | ortu | kirim materi, buat draf dengan AI |
| PATCH | `/api/materials/:id` | ortu | perbaiki atau terbitkan |
| DELETE | `/api/materials/:id` | ortu | hapus |
| POST | `/api/attempts` | anak | mulai quiz |
| POST | `/api/attempts/:id/answers` | anak | kirim satu jawaban, dapat nilai |
| POST | `/api/attempts/:id/finish` | anak | hitung bintang |

## Environment variable backend

`DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL`, `DEEPSEEK_BASE_URL`, `DATABASE_URL`, `FAMILY_CODE`, `PARENT_PIN`, `TOKEN_SECRET`, `AI_MONTHLY_TOKEN_LIMIT`

## Folder

```
frontend/    React + Vite + TypeScript
backend/     Rust + Axum
supabase/    schema.sql
docs/        rancangan dan mockup
```

## Tahapan

1. Login, input teks, rangkuman dan quiz, periksa dan terbitkan, mengerjakan quiz.
2. Upload TXT, DOCX, XLSX, dan link.
3. Bintang, riwayat nilai, tombol "Bacakan".
4. Foto halaman buku (opsional).
