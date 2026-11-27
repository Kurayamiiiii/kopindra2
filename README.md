# SIKOPINDRA self-hosted

Aplikasi ini memakai PostgreSQL yang di-host sendiri dan API Node.js. Browser hanya mengakses API same-origin; kredensial database tidak pernah dikirim ke browser.

## Menjalankan dengan Docker Compose

1. Salin `.env.example` menjadi `.env`.
2. Ganti `POSTGRES_PASSWORD` dengan kata sandi acak yang kuat dan `SESSION_SECRET` dengan nilai acak minimal 32 karakter. Jangan commit `.env`.
3. Jalankan `docker compose up --build -d`.
4. Buat akun admin dengan `docker compose exec app npm run create-admin`. Kata sandi dimasukkan tanpa ditampilkan.
5. Buka `http://localhost:3000`.

Tabel aplikasi dan tabel sesi dibuat otomatis saat server mulai. Data PostgreSQL disimpan di volume Docker `postgres_data`; jangan hapus volume tersebut jika data ingin dipertahankan. PostgreSQL hanya tersedia di jaringan internal Compose, bukan langsung terekspos ke internet.

Penggantian ini tidak menyalin akun admin atau data anggota dari proyek Supabase lama. Buat akun admin baru dengan langkah di atas; ekspor dan impor data lama secara terpisah bila diperlukan.

Di Windows PowerShell, langkah pertama dapat dilakukan dengan:

```powershell
Copy-Item .env.example .env
```

Untuk HTTPS di produksi, letakkan reverse proxy TLS di depan aplikasi dan atur `TRUST_PROXY=true` bila proxy tersebut meneruskan header proxy standar.

## Menjalankan tanpa Docker

Gunakan Node.js 20 atau lebih baru dan PostgreSQL yang dapat diakses dari mesin aplikasi. Salin `.env.example` menjadi `.env`, lalu isi variabel `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, dan `DB_PASSWORD` sesuai server PostgreSQL Anda. Jalankan:

```sh
npm install
npm start
```

Buat admin dengan `npm run create-admin`. Server menyiapkan tabel aplikasi pada startup.

## Backup

Cadangkan PostgreSQL secara teratur. Contoh untuk layanan Compose:

```sh
docker compose exec -T db pg_dump -U sikopindra sikopindra > backup.sql
```

Ganti user dan nama database pada perintah tersebut jika nilai di `.env` berbeda.
