import { Router } from 'express';
import { query } from '../../db/pool.js';
import { kodeKonfirmasiLimiter, submitKehadiranLimiter } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import {
  findKehadiranByKode,
  generateKodeKonfirmasi,
  hashKodeKonfirmasi,
} from '../../utils/kodeKonfirmasi.js';
import { AppError, sendSuccess } from '../../utils/response.js';
import {
  deleteBuktiFile,
  uploadBuktiMiddleware,
  validateAndSaveBukti,
} from '../../utils/upload.js';
import { submitKehadiranSchema, updateKehadiranTamuSchema } from './kehadiran.schema.js';

export const publicRouter = Router();

// #5 GET /api/public/acara — hanya acara AKTIF, field publik saja (REQ-HDR-007)
publicRouter.get('/acara', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT a.id,
              a.nama_acara AS "namaAcara",
              a.nama_mempelai AS "namaMempelai",
              TO_CHAR(a.tanggal, 'YYYY-MM-DD') AS tanggal,
              a.waktu::text AS waktu,
              a.lokasi,
              k.nama_kategori AS kategori
       FROM acara_pernikahan a
       JOIN kategori_acara k ON k.id = a.kategori_id
       WHERE a.status = 'AKTIF'
       ORDER BY a.tanggal ASC, a.waktu ASC`,
    );

    sendSuccess(res, result.rows);
  } catch (err) {
    next(err);
  }
});

// #6 POST /api/public/kehadiran — kirim kehadiran + bukti, kembalikan kode konfirmasi sekali
publicRouter.post(
  '/kehadiran',
  submitKehadiranLimiter,
  uploadBuktiMiddleware.single('bukti'),
  validateBody(submitKehadiranSchema),
  async (req, res, next) => {
    let savedFilename: string | null = null;
    try {
      const { acaraId, namaTamu, statusHadir, jumlahOrang } = req.body;

      const acaraRes = await query<{ id: number; status: string }>(
        'SELECT id, status FROM acara_pernikahan WHERE id = $1',
        [acaraId],
      );
      if (acaraRes.rows.length === 0) {
        throw new AppError(404, 'EVENT_NOT_FOUND', 'Acara tidak ditemukan');
      }
      if (acaraRes.rows[0].status !== 'AKTIF') {
        throw new AppError(409, 'EVENT_ARCHIVED', 'Acara sudah diarsipkan dan tidak menerima pengajuan baru');
      }

      savedFilename = await validateAndSaveBukti(req.file);
      const kodeKonfirmasi = generateKodeKonfirmasi();
      const kodeHash = await hashKodeKonfirmasi(kodeKonfirmasi);

      const result = await query(
        `INSERT INTO kehadiran_tamu
           (acara_id, kode_konfirmasi_hash, nama_tamu, status_hadir, jumlah_orang, status_verifikasi, bukti_path)
         VALUES ($1, $2, $3, $4, $5, 'MENUNGGU', $6)
         RETURNING id,
                   acara_id AS "acaraId",
                   nama_tamu AS "namaTamu",
                   status_hadir AS "statusHadir",
                   jumlah_orang AS "jumlahOrang",
                   status_verifikasi AS "statusVerifikasi"`,
        [acaraId, kodeHash, namaTamu, statusHadir, jumlahOrang, savedFilename],
      );

      sendSuccess(res, { ...result.rows[0], kodeKonfirmasi }, 201);
    } catch (err) {
      if (savedFilename) {
        await deleteBuktiFile(savedFilename).catch(() => undefined);
      }
      next(err);
    }
  },
);

// #7 GET /api/public/kehadiran/:kode — hanya nama, jumlahOrang, statusHadir, statusVerifikasi
publicRouter.get('/kehadiran/:kode', kodeKonfirmasiLimiter, async (req, res, next) => {
  try {
    const found = await findKehadiranByKode(String(req.params.kode));
    if (!found) {
      throw new AppError(404, 'NOT_FOUND', 'Kode konfirmasi tidak ditemukan');
    }

    sendSuccess(res, {
      nama: found.nama_tamu,
      jumlahOrang: found.jumlah_orang,
      statusHadir: found.status_hadir,
      statusVerifikasi: found.status_verifikasi,
    });
  } catch (err) {
    next(err);
  }
});

// #7 PUT /api/public/kehadiran/:kode — ubah selama MENUNGGU / DITOLAK -> kembali MENUNGGU
publicRouter.put(
  '/kehadiran/:kode',
  kodeKonfirmasiLimiter,
  uploadBuktiMiddleware.single('bukti'),
  async (req, res, next) => {
    let newFilename: string | null = null;
    try {
      const found = await findKehadiranByKode(String(req.params.kode));
      if (!found) {
        throw new AppError(404, 'NOT_FOUND', 'Kode konfirmasi tidak ditemukan');
      }

      if (found.status_verifikasi === 'TERVERIFIKASI') {
        throw new AppError(
          409,
          'ALREADY_VERIFIED',
          'Kehadiran yang sudah terverifikasi tidak dapat diubah',
        );
      }

      const hasBodyFields =
        req.body &&
        (req.body.namaTamu !== undefined ||
          req.body.statusHadir !== undefined ||
          req.body.jumlahOrang !== undefined);

      if (!hasBodyFields && !req.file) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Minimal satu data atau berkas bukti harus diperbarui');
      }

      const parsed = hasBodyFields
        ? updateKehadiranTamuSchema.parse(req.body)
        : ({} as { namaTamu?: string; statusHadir?: 'HADIR' | 'TIDAK_HADIR'; jumlahOrang?: number });

      if (req.file) {
        newFilename = await validateAndSaveBukti(req.file);
      }

      const nextStatusHadir = parsed.statusHadir ?? found.status_hadir;
      const nextJumlahOrang =
        nextStatusHadir === 'TIDAK_HADIR' ? 1 : (parsed.jumlahOrang ?? found.jumlah_orang);

      const updated = await query(
        `UPDATE kehadiran_tamu
         SET nama_tamu = $1,
             status_hadir = $2,
             jumlah_orang = $3,
             bukti_path = $4,
             status_verifikasi = 'MENUNGGU',
             alasan = NULL,
             verified_by = NULL,
             verified_at = NULL,
             updated_at = now()
         WHERE id = $5
         RETURNING nama_tamu AS nama,
                   jumlah_orang AS "jumlahOrang",
                   status_hadir AS "statusHadir",
                   status_verifikasi AS "statusVerifikasi"`,
        [
          parsed.namaTamu ?? found.nama_tamu,
          nextStatusHadir,
          nextJumlahOrang,
          newFilename ?? found.bukti_path,
          found.id,
        ],
      );

      // D-09: hapus berkas lama setelah berkas baru berhasil tersimpan
      if (newFilename && found.bukti_path) {
        await deleteBuktiFile(found.bukti_path).catch(() => undefined);
      }

      sendSuccess(res, updated.rows[0]);
    } catch (err) {
      if (newFilename) {
        await deleteBuktiFile(newFilename).catch(() => undefined);
      }
      next(err);
    }
  },
);

// #7 DELETE /api/public/kehadiran/:kode — batalkan selama MENUNGGU / DITOLAK
publicRouter.delete('/kehadiran/:kode', kodeKonfirmasiLimiter, async (req, res, next) => {
  try {
    const found = await findKehadiranByKode(String(req.params.kode));
    if (!found) {
      throw new AppError(404, 'NOT_FOUND', 'Kode konfirmasi tidak ditemukan');
    }

    if (found.status_verifikasi === 'TERVERIFIKASI') {
      throw new AppError(
        409,
        'ALREADY_VERIFIED',
        'Kehadiran yang sudah terverifikasi tidak dapat dibatalkan',
      );
    }

    await query('DELETE FROM kehadiran_tamu WHERE id = $1', [found.id]);
    await deleteBuktiFile(found.bukti_path);

    sendSuccess(res, { deleted: true });
  } catch (err) {
    next(err);
  }
});
