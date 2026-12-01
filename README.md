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

## Deploy ke Railway

Railway dapat membangun aplikasi dari `Dockerfile` dan menyediakan PostgreSQL terkelola. Seluruh aplikasi (halaman, API, dan database) berjalan pada satu origin, sehingga sesi login tidak bergantung pada cookie lintas situs. Repository tetap berada di GitHub; gunakan domain Railway untuk membuka aplikasi, bukan URL GitHub Pages.

1. Buat project Railway dan deploy repository ini dari GitHub. Railway mendeteksi `Dockerfile` secara otomatis.
2. Tambahkan layanan PostgreSQL ke project yang sama.
3. Pada Variables layanan aplikasi, atur:
   - `DATABASE_URL=${{Postgres.DATABASE_URL}}` — ganti `Postgres` dengan nama layanan database jika berbeda.
   - `SESSION_SECRET` — nilai acak minimal 32 karakter. Contoh untuk membuat nilai acak dengan Node.js: `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`.
   - `TRUST_PROXY=true` agar cookie sesi aman bekerja di belakang HTTPS proxy Railway.

   Jangan masukkan kredensial ke repository. `DATABASE_URL` harus merujuk ke variable dari layanan PostgreSQL, bukan disalin ke file.
4. Deploy layanan aplikasi, lalu buat domain publik HTTPS di **Settings → Networking → Public Networking**.
5. Untuk membuat admin di database Railway, pasang Railway CLI dan dependency proyek (`npm install`; di PowerShell gunakan `npm.cmd install` bila perlu), lalu login dan tautkan terminal ke project serta layanan aplikasi. Jalankan `railway run node create-admin.js`, kemudian masukkan email dan kata sandi admin saat diminta.

Untuk konfigurasi database di luar Docker, aplikasi dan script admin menerima `DATABASE_URL`; konfigurasi `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, dan `DB_PASSWORD` tetap didukung.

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
