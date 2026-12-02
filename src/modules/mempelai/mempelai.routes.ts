import { Router } from 'express';
import { query } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { logAudit } from '../../utils/logger.js';
import { AppError, sendSuccess } from '../../utils/response.js';

export const mempelaiRouter = Router();

mempelaiRouter.use(requireAuth, requireRole('MEMPELAI'));

function sanitizeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // D-12: cegah CSV injection
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

async function assertEventOwnership(acaraId: number, mempelaiId: number): Promise<void> {
  const res = await query<{ id: number; mempelai_id: number }>(
    'SELECT id, mempelai_id FROM acara_pernikahan WHERE id = $1',
    [acaraId],
  );
  if (res.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Acara tidak ditemukan');
  }
  if (res.rows[0].mempelai_id !== mempelaiId) {
    throw new AppError(403, 'FORBIDDEN', 'Anda tidak memiliki akses ke acara ini');
  }
}

// #18 GET /api/mempelai/acara (REQ-EXP-001)
mempelaiRouter.get('/acara', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT a.id,
              a.kategori_id AS "kategoriId",
              k.nama_kategori AS "namaKategori",
              a.nama_acara AS "namaAcara",
              a.nama_mempelai AS "namaMempelai",
              TO_CHAR(a.tanggal, 'YYYY-MM-DD') AS tanggal,
              a.waktu::text AS waktu,
              a.lokasi,
              a.alamat,
              a.deskripsi,
              a.status,
              a.created_at AS "createdAt",
              a.updated_at AS "updatedAt"
       FROM acara_pernikahan a
       JOIN kategori_acara k ON k.id = a.kategori_id
       WHERE a.mempelai_id = $1
       ORDER BY a.tanggal ASC, a.waktu ASC`,
      [req.user!.id],
    );

    sendSuccess(res, result.rows);
  } catch (err) {
    next(err);
  }
});

// #19 GET /api/mempelai/acara/:id/kehadiran(?format=csv) (REQ-EXP-001, 002, 003, D-12)
mempelaiRouter.get('/acara/:id/kehadiran', async (req, res, next) => {
  try {
    const acaraId = Number(req.params.id);
    if (!Number.isInteger(acaraId) || acaraId <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID acara tidak valid');
    }

    await assertEventOwnership(acaraId, req.user!.id);

    const rowsRes = await query<{
      namaTamu: string;
      jumlahOrang: number;
      statusHadir: string;
      statusVerifikasi: string;
      verifiedAt: Date | null;
    }>(
      `SELECT nama_tamu AS "namaTamu",
              jumlah_orang AS "jumlahOrang",
              status_hadir AS "statusHadir",
              status_verifikasi AS "statusVerifikasi",
              verified_at AS "verifiedAt"
       FROM kehadiran_tamu
       WHERE acara_id = $1
       ORDER BY created_at ASC`,
      [acaraId],
    );

    if (req.query.format === 'csv') {
      const header = 'nama_tamu,jumlah_orang,status_hadir,status_verifikasi,verified_at';
      const lines = rowsRes.rows.map((r) =>
        [
          sanitizeCsvCell(r.namaTamu),
          sanitizeCsvCell(r.jumlahOrang),
          sanitizeCsvCell(r.statusHadir),
          sanitizeCsvCell(r.statusVerifikasi),
          sanitizeCsvCell(r.verifiedAt ? new Date(r.verifiedAt).toISOString() : ''),
        ].join(','),
      );

      const csv = [header, ...lines].join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="kehadiran-acara-${acaraId}.csv"`,
      );
      res.status(200).send(csv);
      return;
    }

    sendSuccess(res, rowsRes.rows);
  } catch (err) {
    next(err);
  }
});

// #20 GET /api/mempelai/acara/:id/ucapan?q= (REQ-UCP-002, 005)
mempelaiRouter.get('/acara/:id/ucapan', async (req, res, next) => {
  try {
    const acaraId = Number(req.params.id);
    if (!Number.isInteger(acaraId) || acaraId <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID acara tidak valid');
    }

    await assertEventOwnership(acaraId, req.user!.id);

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const params: unknown[] = [acaraId];
    let qFilter = '';
    if (q) {
      params.push(`%${q}%`);
      qFilter = `AND nama_tamu ILIKE $2`;
    }

    const result = await query(
      `SELECT id,
              nama_tamu AS "namaTamu",
              ucapan,
              updated_at AS "updatedAt"
       FROM kehadiran_tamu
       WHERE acara_id = $1 AND ucapan IS NOT NULL ${qFilter}
       ORDER BY updated_at DESC`,
      params,
    );

    sendSuccess(res, result.rows);
  } catch (err) {
    next(err);
  }
});

// #21 DELETE /api/mempelai/ucapan/:id (REQ-UCP-004, D-11)
mempelaiRouter.delete('/ucapan/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID ucapan tidak valid');
    }

    const existing = await query<{ id: number; mempelai_id: number; ucapan: string | null }>(
      `SELECT k.id, a.mempelai_id, k.ucapan
       FROM kehadiran_tamu k
       JOIN acara_pernikahan a ON a.id = k.acara_id
       WHERE k.id = $1`,
      [id],
    );

    if (existing.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Data ucapan tidak ditemukan');
    }

    if (existing.rows[0].mempelai_id !== req.user!.id) {
      throw new AppError(403, 'FORBIDDEN', 'Anda tidak berhak menghapus ucapan pada acara ini');
    }

    await query(`UPDATE kehadiran_tamu SET ucapan = NULL, updated_at = now() WHERE id = $1`, [id]);

    logAudit({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'DELETE_GREETING',
      targetType: 'kehadiran_tamu',
      targetId: id,
    });

    sendSuccess(res, { id, deleted: true });
  } catch (err) {
    next(err);
  }
});
