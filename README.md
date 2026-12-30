# 0056_API_GuestLog

Backend REST API untuk aplikasi **GuestLog**, pendamping aplikasi Android `0056_GuestLog`. API ini mengelola akun Panitia dan Mempelai, acara pernikahan, konfirmasi kehadiran, verifikasi bukti undangan, ucapan tamu, dan ekspor data ke CSV.

## Teknologi

- **Runtime & framework:** Node.js, Express, TypeScript
- **Database:** PostgreSQL (`pg`) dengan koneksi SSL opsional
- **Validasi:** Zod
- **Autentikasi:** JWT dan `bcryptjs`
- **Upload bukti:** Multer memory storage dan pemeriksaan magic bytes
- **Pengujian:** Node.js test runner dan Supertest

## Arsitektur & Struktur Proyek

API menggunakan Express dengan router per fitur, validasi skema pada batas request, dan akses PostgreSQL melalui connection pool.

- `src/app.ts` — konfigurasi middleware, health check, dan registrasi router.
- `src/server.ts` — entry point server dengan graceful shutdown pool PostgreSQL.
- `src/config/` — pembacaan konfigurasi environment.
- `src/db/` — connection pool dan migrasi PostgreSQL.
- `src/middleware/` — autentikasi, RBAC, rate limit, validasi, request logger teredaksi (`X-Request-Id`), dan error handler.
- `src/modules/` — route, skema, dan layanan domain untuk fitur GuestLog.
- `src/utils/` — helper respons, logger, validasi, kode konfirmasi, dan upload.
- `src/jobs/` — job pembersihan bukti undangan.
- `src/scripts/` — skrip administrasi, termasuk pembuatan akun Panitia.
- `tests/` — pengujian API.

## Konfigurasi & Menjalankan API

1. Salin `.env.example` menjadi `.env`, lalu isi URL PostgreSQL dan secret JWT:
   ```bash
   cp .env.example .env
   ```
2. Install dependensi:
   ```bash
   npm install
   ```
3. Jalankan migrasi database:
   ```bash
   npm run migrate
   ```
4. Buat akun Panitia awal:
   ```bash
   npm run seed:panitia -- "KataSandiKuat123"
   ```
5. Jalankan server development atau build untuk production:
   ```bash
   npm run dev
   # atau:
   npm run build
   npm start
   ```

Server menggunakan port `3000` secara default. Android Emulator dapat mengakses backend lokal melalui `http://10.0.2.2:3000/`; perangkat fisik perlu menggunakan alamat IP komputer yang menjalankan server.

`DB_SSL` mengatur penggunaan SSL PostgreSQL. Jika penyedia database menggunakan CA khusus, atur `DB_SSL_CA_PATH` ke lokasi sertifikat PEM. File `.pem` lokal tidak dilacak Git. Health check tersedia di `GET /health` dan `GET /health/db`.

## Status Fitur (F1–F8)

| Fitur | Keterangan | Status |
|---|---|---|
| F1 | Autentikasi, refresh token, logout, dan RBAC | Selesai |
| F2 | CRUD acara pernikahan dan pengarsipan | Selesai |
| F3 | Kategori acara tetap (`Akad` & `Resepsi`) tanpa CRUD | Selesai |
| F4 | CRUD akun Mempelai dan pengelolaan status | Selesai |
| F5 | Pengiriman kehadiran tamu dan upload bukti privat | Selesai |
| F6 | Verifikasi kehadiran dan input manual Panitia | Selesai |
| F7 | Ucapan tamu melalui kode konfirmasi | Selesai |
| F8 | Pengelolaan ucapan Mempelai dan ekspor CSV | Selesai |
| Job | Pembersihan bukti lama setelah 30 hari | Selesai |

## Pengujian

```bash
npm run typecheck
npm test
```

Koleksi request Postman tersedia di `postman/GuestLog_API.postman_collection.json`. Keputusan implementasi dicatat di [DECISIONS.md](./DECISIONS.md).

## 4. Progress Mingguan (Weekly Progress)

Linimasa berikut merangkum riwayat implementasi backend GuestLog. Tanggal commit menggunakan zona waktu WIB.

### 📅 Minggu 1 (23–29 November 2026)

- **Konfigurasi dan database** (`2c3cc85`, `d94a6f2`). Penyiapan TypeScript, environment, PostgreSQL SSL, dan migrasi skema awal.
- **Autentikasi dan middleware** (`d926812`, `1f5a376`, `0855d1d`). Penambahan logger, error handler, validasi request, JWT, RBAC, rate limiter, serta alur autentikasi.
- **Fitur Panitia dan Mempelai** (`9fa87de`, `4390cbf`, `bb668c8`). Implementasi kategori, pengguna, acara, upload bukti, dan pengiriman kehadiran.

### 📅 Minggu 2 (30 November–6 Desember 2026)

- **Verifikasi dan ucapan** (`062783f`, `c3c88f1`). Penambahan verifikasi kehadiran, input manual Panitia, dan ucapan tamu melalui kode konfirmasi.
- **Pengelolaan Mempelai dan operasional** (`1c92271`, `7fc0d21`). Penambahan pengelolaan ucapan, ekspor CSV, job pembersihan bukti, dan entry point server.
- **Dokumentasi serta pengujian API** (`b3607d1`, `ef0f1b6`). Penambahan pengujian endpoint, koleksi Postman, dan dokumentasi awal.

### 📅 Minggu 3 (7–13 Desember 2026)

- **Validasi request** (`a498093`). Penguatan validasi nama, email, tanggal/waktu, ID, serta parameter pagination dan penambahan cakupan pengujian.

### 📅 Minggu 4 (14–20 Desember 2026)

- **Pemisahan layanan domain** (`9409538`). Ekstraksi operasi acara dan verifikasi kehadiran dari route ke modul layanan.

### 📅 Minggu 5 (21–27 Desember 2026)

- **Koneksi database dan health check** (`7123cbb`). Dukungan CA certificate PostgreSQL dan endpoint pemeriksaan koneksi database.
- **Pembersihan dependensi** (`0c09e94`). Penghapusan dependensi yang tidak digunakan dari manifest dan lockfile.

### 📅 Minggu 6 (28–30 Desember 2026)

- **Dokumentasi progres backend.** Penyelarasan README API dengan dokumentasi aplikasi Android dan pencatatan rangkuman mingguan hingga 30 Desember.
- **Penanganan JSON dan validasi environment** (`e2ceffa`). Menangani body JSON rusak sebagai `400 INVALID_JSON` dan memperketat pemeriksaan port, skema database, serta secret JWT saat startup.
- **Observability dan shutdown rapi** (`de634d0`). Menambahkan request logger teredaksi (`X-Request-Id`, sensor `:kode` tamu) serta graceful shutdown untuk server HTTP dan pool PostgreSQL.
- **Pemisahan layanan pengguna dan mempelai** (`8a321b9`). Memindahkan query SQL dan builder CSV dari route ke `pengguna.service.ts` dan `mempelai.service.ts`.
- **Perluasan pengujian keamanan dan utilitas** (`3c6373b`). Menambahkan pengujian proteksi CSV injection, redaksi log, validasi environment, kode konfirmasi, dan pemetaan error handler.
- **Pembaruan koleksi Postman** (`126dee5`). Melengkapi seluruh endpoint `health`, CRUDS Panitia, unggahan `formdata` publik, dan endpoint Mempelai.
- **Kategori tetap Akad dan Resepsi** (`4734840`). Menghapus endpoint CRUD kategori (`POST`/`PUT`/`DELETE`), menambahkan migrasi `002_fixed_categories.sql` beserta constraint `chk_kategori_fixed`, dan membatasi pilihan kategori ke `Akad` atau `Resepsi`.
- **Validasi alamat terstruktur 4 tingkat** (`d9a666b`). Mewajibkan format `Kelurahan/Desa, Kec. Kecamatan, Kabupaten/Kota, Provinsi` saat membuat acara agar selaras dengan pemilih wilayah offline Android (`D-16`).

**Total 33 commit pengembangan lokal di atas initial commit (total 34 commit di repositori).**
