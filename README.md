# 0056_API_GuestLog

Backend REST API untuk aplikasi **GuestLog** (Pengelolaan Acara Pernikahan, Kehadiran Tamu, Verifikasi, Ucapan, dan Ekspor CSV), dibangun dengan **Node.js + Express + TypeScript + PostgreSQL** sesuai `SRS_GuestLog.md`.

## Teknologi & Library Utama

- **Runtime & Framework:** Node.js, Express (`^4.21.2`), TypeScript (`^5.7.2`)
- **Database:** PostgreSQL (`pg ^8.13.3`) dengan dukungan SSL
- **Autentikasi & Keamanan:** `jsonwebtoken ^9.0.2`, `bcryptjs`, `helmet ^8.0.0`, `express-rate-limit ^7.5.0`, `zod ^3.24.1`
- **Upload & Validasi Magic Bytes (D-08):** `multer ^1.4.5-lts.1` (memoryStorage, maks 2 MB) + `file-type ^19.6.0` (JPG, PNG, PDF)

## Cara Instalasi & Menjalankan

1. Salin `.env.example` menjadi `.env` dan isi kredensial PostgreSQL cloud serta secret JWT:
   ```bash
   cp .env.example .env
   ```
2. Install dependensi:
   ```bash
   npm install
   ```
3. Jalankan migrasi skema database:
   ```bash
   npm run migrate
   ```
4. Buat akun Panitia awal (kata sandi diambil dari argumen atau `SEED_PANITIA_PASSWORD`):
   ```bash
   npm run seed:panitia -- "KataSandiKuat123"
   ```
5. Jalankan server pengembangan atau produksi:
   ```bash
   npm run dev
   # atau build & start:
   npm run build && npm start
   ```
6. Jalankan job pembersihan bukti > 30 hari:
   ```bash
   npm run job:cleanup-bukti
   ```
7. Jalankan test otomatis:
   ```bash
   npm run build && npm test
   ```

## Status Fitur (F1 – F8)

| Fitur | Modul | Status |
|---|---|---|
| F1 | Autentikasi & Otorisasi (Register, Login, Refresh Rotasi, Logout, RBAC) | Selesai |
| F2 | Manajemen Acara (CRUDS + Arsip otomatis jika ada kehadiran) | Selesai |
| F3 | Manajemen Kategori Acara (CRUDS + Tolak hapus 409 jika dipakai) | Selesai |
| F4 | Manajemen Pengguna (CRUDS + Aktivasi & Nonaktif cabut token) | Selesai |
| F5 | Pengiriman Kehadiran Tamu (Publik, Bukti Magic Bytes, Kode Konfirmasi) | Selesai |
| F6 | Verifikasi Kehadiran (Antrian, Bukti Privat, Input Manual, Tanpa Ucapan) | Selesai |
| F7 | Ucapan Tamu (CRUD Tamu terverifikasi, Read/Search/Delete Mempelai) | Selesai |
| F8 | Ekspor CSV Kehadiran (UTF-8, Sanitasi CSV Injection, Kepemilikan) | Selesai |
| Job | Pembersihan berkas bukti 30 hari setelah tanggal acara | Selesai |

## Dokumentasi API

Koleksi Postman tersedia di `postman/GuestLog_API.postman_collection.json`.
Catatan keputusan implementasi tersedia di `DECISIONS.md`.
