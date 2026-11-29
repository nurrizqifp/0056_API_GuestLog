import bcrypt from 'bcryptjs';
import fs from 'node:fs/promises';
import { Router } from 'express';
import { query } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { logAudit } from '../../utils/logger.js';
import { AppError, sendSuccess } from '../../utils/response.js';
import { deleteBuktiFile, resolveBuktiPath } from '../../utils/upload.js';
import { manualKehadiranSchema, verifyKehadiranSchema } from './kehadiran.schema.js';

export const panitiaKehadiranRouter = Router();

panitiaKehadiranRouter.use(requireAuth, requireRole('PANITIA'));

// G-04: Semua query Panitia memilih kolom eksplisit TANPA ucapan
const PANITIA_KEHADIRAN_COLS = `
  id,
  acara_id AS "acaraId",
  verified_by AS "verifiedBy",
  nama_tamu AS "namaTamu",
  status_hadir AS "statusHadir",
  jumlah_orang AS "jumlahOrang",
  status_verifikasi AS "statusVerifikasi",
  alasan,
  (bukti_path IS NOT NULL) AS "hasBukti",
  verified_at AS "verifiedAt",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

// #15 GET /api/panitia/acara/:id/kehadiran
panitiaKehadiranRouter.get('/acara/:id/kehadiran', async (req, res, next) => {
  try {
    const acaraId = Number(req.params.id);
    if (!Number.isInteger(acaraId) || acaraId <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID acara tidak valid');
    }

    const acara = await query('SELECT id FROM acara_pernikahan WHERE id = $1', [acaraId]);
    if (acara.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Acara tidak ditemukan');
    }

    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const conditions: string[] = ['acara_id = $1'];
    const params: unknown[] = [acaraId];

    if (status) {
      if (!['MENUNGGU', 'TERVERIFIKASI', 'DITOLAK'].includes(status)) {
        throw new AppError(400, 'INVALID_STATUS', 'Filter status verifikasi tidak valid');
      }
      params.push(status);
      conditions.push(`status_verifikasi = $${params.length}`);
    }

    // Jika q bukan kode konfirmasi 8 karakter, filter langsung di SQL
    const looksLikeKode = /^[A-Za-z0-9]{8}$/.test(q);
    if (q && !looksLikeKode) {
      params.push(`%${q}%`);
      conditions.push(`nama_tamu ILIKE $${params.length}`);
    }

    const result = await query<{
      id: number;
      kode_konfirmasi_hash?: string | null;
      namaTamu: string;
    }>(
      `SELECT ${PANITIA_KEHADIRAN_COLS}
       FROM kehadiran_tamu
       WHERE ${conditions.join(' AND ')}
       ORDER BY created_at DESC`,
      params,
    );

    if (q && looksLikeKode) {
      const hashRes = await query<{ id: number; kode_konfirmasi_hash: string | null }>(
        `SELECT id, kode_konfirmasi_hash
         FROM kehadiran_tamu
         WHERE ${conditions.join(' AND ')}`,
        params,
      );
      const matchedIds = new Set<number>();
      const upperQ = q.toUpperCase();
      for (const r of hashRes.rows) {
        if (r.kode_konfirmasi_hash && (await bcrypt.compare(upperQ, r.kode_konfirmasi_hash))) {
          matchedIds.add(r.id);
        }
      }
      const filtered = result.rows.filter(
        (r) => matchedIds.has(r.id) || r.namaTamu.toLowerCase().includes(q.toLowerCase()),
      );
      sendSuccess(res, filtered);
      return;
    }

    sendSuccess(res, result.rows);
  } catch (err) {
    next(err);
  }
});

// #15 POST /api/panitia/acara/:id/kehadiran — input manual Panitia (REQ-VER-001)
panitiaKehadiranRouter.post(
  '/acara/:id/kehadiran',
  validateBody(manualKehadiranSchema),
  async (req, res, next) => {
    try {
      const acaraId = Number(req.params.id);
      if (!Number.isInteger(acaraId) || acaraId <= 0) {
        throw new AppError(400, 'INVALID_ID', 'ID acara tidak valid');
      }

      const acara = await query('SELECT id FROM acara_pernikahan WHERE id = $1', [acaraId]);
      if (acara.rows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Acara tidak ditemukan');
      }

      const { namaTamu, statusHadir, jumlahOrang, alasan } = req.body;
      const result = await query(
        `INSERT INTO kehadiran_tamu
           (acara_id, verified_by, kode_konfirmasi_hash, nama_tamu, status_hadir, jumlah_orang, status_verifikasi, alasan, verified_at)
         VALUES ($1, $2, NULL, $3, $4, $5, 'TERVERIFIKASI', $6, now())
         RETURNING ${PANITIA_KEHADIRAN_COLS}`,
        [acaraId, req.user!.id, namaTamu, statusHadir, jumlahOrang, alasan],
      );

      sendSuccess(res, result.rows[0], 201);
    } catch (err) {
      next(err);
    }
  },
);

// #16 GET /api/panitia/kehadiran/:id
panitiaKehadiranRouter.get('/kehadiran/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID kehadiran tidak valid');
    }

    const result = await query(
      `SELECT ${PANITIA_KEHADIRAN_COLS}
       FROM kehadiran_tamu
       WHERE id = $1`,
      [id],
    );

    if (result.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Data kehadiran tidak ditemukan');
    }

    sendSuccess(res, result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// #17 GET /api/panitia/kehadiran/:id/bukti
panitiaKehadiranRouter.get('/kehadiran/:id/bukti', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID kehadiran tidak valid');
    }

    const result = await query<{ bukti_path: string | null }>(
      'SELECT bukti_path FROM kehadiran_tamu WHERE id = $1',
      [id],
    );

    if (result.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Data kehadiran tidak ditemukan');
    }

    const buktiPath = result.rows[0].bukti_path;
    if (!buktiPath) {
      throw new AppError(404, 'FILE_NOT_FOUND', 'Bukti undangan tidak tersedia');
    }

    const absolutePath = resolveBuktiPath(buktiPath);
    try {
      await fs.access(absolutePath);
    } catch {
      throw new AppError(404, 'FILE_NOT_FOUND', 'Berkas bukti tidak ditemukan di penyimpanan');
    }

    res.sendFile(absolutePath);
  } catch (err) {
    next(err);
  }
});

// #16 PUT /api/panitia/kehadiran/:id — verifikasi / tolak (REQ-VER-003, 006, 007)
panitiaKehadiranRouter.put(
  '/kehadiran/:id',
  validateBody(verifyKehadiranSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new AppError(400, 'INVALID_ID', 'ID kehadiran tidak valid');
      }

      const existing = await query<{ id: number; status_verifikasi: string }>(
        'SELECT id, status_verifikasi FROM kehadiran_tamu WHERE id = $1',
        [id],
      );
      if (existing.rows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Data kehadiran tidak ditemukan');
      }

      if (existing.rows[0].status_verifikasi !== 'MENUNGGU') {
        throw new AppError(
          409,
          'STATUS_ALREADY_FINAL',
          'Status verifikasi sudah final dan tidak dapat diubah langsung',
        );
      }

      const { statusVerifikasi, alasan } = req.body;
      const result = await query(
        `UPDATE kehadiran_tamu
         SET status_verifikasi = $1,
             alasan = $2,
             verified_by = $3,
             verified_at = now(),
             updated_at = now()
         WHERE id = $4
         RETURNING ${PANITIA_KEHADIRAN_COLS}`,
        [statusVerifikasi, statusVerifikasi === 'DITOLAK' ? alasan : null, req.user!.id, id],
      );

      sendSuccess(res, result.rows[0]);
    } catch (err) {
      next(err);
    }
  },
);

// #16 DELETE /api/panitia/kehadiran/:id — hapus kehadiran + berkas bukti (REQ-VER-004)
panitiaKehadiranRouter.delete('/kehadiran/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID kehadiran tidak valid');
    }

    const existing = await query<{ id: number; bukti_path: string | null }>(
      'SELECT id, bukti_path FROM kehadiran_tamu WHERE id = $1',
      [id],
    );
    if (existing.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Data kehadiran tidak ditemukan');
    }

    await query('DELETE FROM kehadiran_tamu WHERE id = $1', [id]);
    await deleteBuktiFile(existing.rows[0].bukti_path);

    logAudit({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'DELETE_ATTENDANCE',
      targetType: 'kehadiran_tamu',
      targetId: id,
    });

    sendSuccess(res, { id, deleted: true });
  } catch (err) {
    next(err);
  }
});
