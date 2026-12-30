# DECISIONS.md — GuestLog API (v1.0)

Catatan keputusan desain & implementasi berdasarkan **Bagian 11 (Ambiguitas dan Default Keputusan)** di `SRS_GuestLog.md`.

| ID | Keputusan | Alasan & Dampak |
|---|---|---|
| D-01 | Panjang `nama_tamu` menggunakan **3–60 karakter**. | Mengikuti skema database `VARCHAR(60)` pada `kehadiran_tamu.nama_tamu` (mengalahkan teks 3–100 di REQ-HDR-001). |
| D-02 | Kode konfirmasi Tamu (8 karakter CSPRNG) di-hash menggunakan **bcrypt** (`kode_konfirmasi_hash`). Lookup mengambil kandidat `kode_konfirmasi_hash IS NOT NULL` lalu membandingkan dengan `bcrypt.compare` (dibatasi rate limit 20/IP/jam). | Mematuhi G-05 / NFR-SEC-004 tanpa mengubah skema. **Risiko kinerja:** O(N) `bcrypt.compare` saat lookup; layak untuk skala target ≤ 1.000 kehadiran per acara. |
| D-03 | Menambahkan `GET /api/public/kehadiran/{kode}/ucapan` untuk Tamu membaca ucapannya sendiri. | `GET /api/public/kehadiran/{kode}` tetap tidak mengembalikan ucapan sesuai REQ-HDR-003. |
| D-04 | Fitur "ubah profil sendiri" untuk Mempelai tidak diimplementasikan di v1.0. | Tidak ada endpoint/REQ terkait pada SRS v0.3. |
| D-05 | Audit penghapusan kehadiran/ucapan dicatat lewat **log terstruktur server** (aktor, aksi, ID target, waktu, tanpa data sensitif). | Tidak menambah tabel baru di luar skema SRS; verifikasi tetap tercatat di `verified_by` dan `verified_at`. |
| D-06 | Format respons standar: sukses `{ "data": ... }`, error `{ "error": { "code": "...", "message": "...", "fields": { ... } } }`, seluruh field JSON `camelCase`. | Konsisten untuk konsumsi Retrofit/Kotlinx Serialization di Android. |
| D-07 | Parameter pencarian standar: `q`, `status`, `kategoriId`, `tanggal` (`YYYY-MM-DD`), `page`, `limit`, serta `format=csv` pada `/api/mempelai/acara/:id/kehadiran`. | Memenuhi kebutuhan Search & Filter pada F2–F8. |
| D-08 | Unggah multipart menggunakan `multer` (memoryStorage, batas 2 MB) dan validasi magic bytes menggunakan `file-type` (JPG, PNG, PDF). | Memastikan tipe file diperiksa dari isi file, bukan ekstensi/Content-Type header (G-14 / T-19). |
| D-09 | Saat Tamu mengganti bukti pada `PUT /api/public/kehadiran/:kode`, berkas bukti lama dihapus setelah berkas baru berhasil tersimpan. | Mencegah file yatim (*orphan files*) di volume privat. |
| D-10 | Tamu mengubah/membatalkan kehadiran `TERVERIFIKASI`, atau mengubah ucapan pada/setelah tanggal acara ditolak dengan **409 Conflict**. | Menjaga integritas data terverifikasi dan batas waktu ucapan (REQ-VER-006, REQ-UCP-003). |
| D-11 | Penghapusan ucapan oleh Mempelai men-set `kehadiran_tamu.ucapan = NULL` (baris kehadiran tetap ada) dan dicatat di log terstruktur (D-05). | Riwayat kehadiran tamu tetap utuh. |
| D-12 | Ekspor CSV menggunakan encoding UTF-8 dengan header tetap `nama_tamu,jumlah_orang,status_hadir,status_verifikasi,verified_at` (tanpa `ucapan` dan `bukti_path`) serta sanitasi prefix `=`, `+`, `-`, `@` dengan `'`. | Mencegah CSV injection dan mematuhi privasi/otorisasi (REQ-EXP-002, REQ-EXP-003). |
| D-13 | Pengajuan kehadiran ke acara berstatus `ARSIP` ditolak dengan **409 Conflict** (atau 404 jika tidak ditemukan). | Acara arsip tidak tampil di daftar publik dan tidak menerima pengajuan baru. |
| D-14 | Verifikasi email tidak diimplementasikan di v1.0. | Aktivasi akun Mempelai dilakukan oleh Panitia (F4). |
| D-15 | Kategori acara dikunci hanya 2 pilihan tetap (`Akad` dan `Resepsi`) tanpa endpoint CRUD (hanya `GET` read-only + DB `CHECK` constraint `chk_kategori_fixed`). | Permintaan penyederhanaan domain oleh pemilik proyek; endpoint `POST`/`PUT`/`DELETE /api/panitia/kategori` dinonaktifkan (`404`). |
| D-16 | `alamat` acara wajib berformat wilayah resmi Indonesia 4 tingkat (`Kelurahan/Desa, Kec. Kecamatan, Kabupaten/Kota, Provinsi`) yang dipilih dari dataset offline di Android dan divalidasi di API; `lokasi` menyimpan nama gedung/tempat spesifik (`VARCHAR(100)`). | Menyelaraskan validasi Android dan API tanpa mengubah skema kolom database. |
