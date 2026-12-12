import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../db/pool.js';
import { kodeKonfirmasiLimiter } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import { findKehadiranByKode } from '../../utils/kodeKonfirmasi.js';
import { AppError, sendSuccess } from '../../utils/response.js';
import { getTodayLocalIso, meaningfulTextSchema } from '../../utils/validators.js';

const ucapanSchema = z.object({
  ucapan: meaningfulTextSchema('Ucapan', 1, 500, 1),
});

export const publicUcapanRouter = Router();

function isOnOrAfterEventDate(tanggalAcara: string): boolean {
  return getTodayLocalIso() >= tanggalAcara;
}

// #8 GET /api/public/kehadiran/:kode/ucapan (D-03, REQ-UCP-002)
publicUcapanRouter.get('/kehadiran/:kode/ucapan', kodeKonfirmasiLimiter, async (req, res, next) => {
  try {
    const found = await findKehadiranByKode(String(req.params.kode));
    if (!found) {
      throw new AppError(404, 'NOT_FOUND', 'Kode konfirmasi tidak ditemukan');
    }

    sendSuccess(res, { ucapan: found.ucapan });
  } catch (err) {
    next(err);
  }
});

// #8 PUT /api/public/kehadiran/:kode/ucapan (REQ-UCP-001, 003, D-10)
publicUcapanRouter.put(
  '/kehadiran/:kode/ucapan',
  kodeKonfirmasiLimiter,
  validateBody(ucapanSchema),
  async (req, res, next) => {
    try {
      const found = await findKehadiranByKode(String(req.params.kode));
      if (!found) {
        throw new AppError(404, 'NOT_FOUND', 'Kode konfirmasi tidak ditemukan');
      }

      if (found.status_verifikasi !== 'TERVERIFIKASI') {
        throw new AppError(
          403,
          'ATTENDANCE_NOT_VERIFIED',
          'Ucapan hanya dapat ditulis setelah kehadiran terverifikasi',
        );
      }

      // REQ-UCP-003 & D-10: ubah ucapan hanya sebelum tanggal acara
      if (found.ucapan !== null && isOnOrAfterEventDate(found.tanggal_acara)) {
        throw new AppError(
          409,
          'EVENT_DATE_PASSED',
          'Ucapan tidak dapat diubah pada atau setelah tanggal acara',
        );
      }

      const result = await query(
        `UPDATE kehadiran_tamu
         SET ucapan = $1, updated_at = now()
         WHERE id = $2
         RETURNING ucapan, updated_at AS "updatedAt"`,
        [req.body.ucapan, found.id],
      );

      sendSuccess(res, result.rows[0]);
    } catch (err) {
      next(err);
    }
  },
);

// #8 DELETE /api/public/kehadiran/:kode/ucapan (REQ-UCP-004)
publicUcapanRouter.delete(
  '/kehadiran/:kode/ucapan',
  kodeKonfirmasiLimiter,
  async (req, res, next) => {
    try {
      const found = await findKehadiranByKode(String(req.params.kode));
      if (!found) {
        throw new AppError(404, 'NOT_FOUND', 'Kode konfirmasi tidak ditemukan');
      }

      if (found.status_verifikasi !== 'TERVERIFIKASI') {
        throw new AppError(
          403,
          'ATTENDANCE_NOT_VERIFIED',
          'Ucapan hanya dapat dihapus setelah kehadiran terverifikasi',
        );
      }

      await query(
        `UPDATE kehadiran_tamu SET ucapan = NULL, updated_at = now() WHERE id = $1`,
        [found.id],
      );

      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  },
);
