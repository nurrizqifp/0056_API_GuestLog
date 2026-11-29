import { Router } from 'express';
import { query } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { logAudit } from '../../utils/logger.js';
import { AppError, sendSuccess } from '../../utils/response.js';
import { createAcaraSchema, updateAcaraSchema } from './acara.schema.js';

export const acaraRouter = Router();

acaraRouter.use(requireAuth, requireRole('PANITIA'));

function isDateBeforeToday(dateStr: string): boolean {
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
    today.getDate(),
  ).padStart(2, '0')}`;
  return dateStr < todayStr;
}

async function assertKategoriAndMempelai(kategoriId?: number, mempelaiId?: number): Promise<void> {
  if (kategoriId !== undefined) {
    const kat = await query('SELECT id FROM kategori_acara WHERE id = $1', [kategoriId]);
    if (kat.rows.length === 0) {
      throw new AppError(400, 'INVALID_CATEGORY', 'Kategori acara tidak ditemukan', {
        kategoriId: 'Kategori tidak ditemukan',
      });
    }
  }
  if (mempelaiId !== undefined) {
    const mem = await query<{ id: number; role: string }>(
      'SELECT id, role FROM users WHERE id = $1',
      [mempelaiId],
    );
    if (mem.rows.length === 0 || mem.rows[0].role !== 'MEMPELAI') {
      throw new AppError(400, 'INVALID_MEMPELAI', 'Pemilik acara harus akun dengan peran MEMPELAI', {
        mempelaiId: 'Akun Mempelai tidak valid',
      });
    }
  }
}

acaraRouter.get('/', async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const kategoriId = req.query.kategoriId ? Number(req.query.kategoriId) : undefined;
    const tanggal = typeof req.query.tanggal === 'string' ? req.query.tanggal.trim() : '';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = (page - 1) * limit;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (status) {
      if (!['AKTIF', 'ARSIP'].includes(status)) {
        throw new AppError(400, 'INVALID_STATUS', 'Filter status acara tidak valid');
      }
      params.push(status);
      conditions.push(`a.status = $${params.length}`);
    }

    if (kategoriId !== undefined && Number.isInteger(kategoriId) && kategoriId > 0) {
      params.push(kategoriId);
      conditions.push(`a.kategori_id = $${params.length}`);
    }

    if (tanggal) {
      params.push(tanggal);
      conditions.push(`a.tanggal = $${params.length}::date`);
    }

    if (q) {
      params.push(`%${q}%`);
      conditions.push(
        `(a.nama_acara ILIKE $${params.length} OR a.nama_mempelai ILIKE $${params.length} OR k.nama_kategori ILIKE $${params.length} OR a.tanggal::text ILIKE $${params.length})`,
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit, offset);

    const result = await query(
      `SELECT a.id,
              a.kategori_id AS "kategoriId",
              k.nama_kategori AS "namaKategori",
              a.mempelai_id AS "mempelaiId",
              u.nama AS "namaAkunMempelai",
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
       JOIN users u ON u.id = a.mempelai_id
       ${where}
       ORDER BY a.tanggal ASC, a.waktu ASC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    sendSuccess(res, result.rows);
  } catch (err) {
    next(err);
  }
});

acaraRouter.post('/', validateBody(createAcaraSchema), async (req, res, next) => {
  try {
    const body = req.body;
    if (isDateBeforeToday(body.tanggal)) {
      throw new AppError(400, 'INVALID_DATE', 'Tanggal acara tidak boleh sebelum hari ini', {
        tanggal: 'Tanggal tidak boleh sebelum hari ini',
      });
    }

    await assertKategoriAndMempelai(body.kategoriId, body.mempelaiId);

    const result = await query(
      `INSERT INTO acara_pernikahan
         (kategori_id, mempelai_id, nama_acara, nama_mempelai, tanggal, waktu, lokasi, alamat, deskripsi, status)
       VALUES ($1, $2, $3, $4, $5::date, $6::time, $7, $8, $9, 'AKTIF')
       RETURNING id,
                 kategori_id AS "kategoriId",
                 mempelai_id AS "mempelaiId",
                 nama_acara AS "namaAcara",
                 nama_mempelai AS "namaMempelai",
                 TO_CHAR(tanggal, 'YYYY-MM-DD') AS tanggal,
                 waktu::text AS waktu,
                 lokasi,
                 alamat,
                 deskripsi,
                 status,
                 created_at AS "createdAt",
                 updated_at AS "updatedAt"`,
      [
        body.kategoriId,
        body.mempelaiId,
        body.namaAcara,
        body.namaMempelai,
        body.tanggal,
        body.waktu,
        body.lokasi,
        body.alamat ?? null,
        body.deskripsi ?? null,
      ],
    );

    sendSuccess(res, result.rows[0], 201);
  } catch (err) {
    next(err);
  }
});

acaraRouter.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID acara tidak valid');
    }

    const result = await query(
      `SELECT a.id,
              a.kategori_id AS "kategoriId",
              k.nama_kategori AS "namaKategori",
              a.mempelai_id AS "mempelaiId",
              u.nama AS "namaAkunMempelai",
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
       JOIN users u ON u.id = a.mempelai_id
       WHERE a.id = $1`,
      [id],
    );

    if (result.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Acara tidak ditemukan');
    }

    sendSuccess(res, result.rows[0]);
  } catch (err) {
    next(err);
  }
});

acaraRouter.put('/:id', validateBody(updateAcaraSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID acara tidak valid');
    }

    const existing = await query<{
      id: number;
      kategori_id: number;
      mempelai_id: number;
      nama_acara: string;
      nama_mempelai: string;
      tanggal: string;
      waktu: string;
      lokasi: string;
      alamat: string | null;
      deskripsi: string | null;
      status: string;
    }>(
      `SELECT id, kategori_id, mempelai_id, nama_acara, nama_mempelai,
              TO_CHAR(tanggal, 'YYYY-MM-DD') AS tanggal, waktu::text AS waktu,
              lokasi, alamat, deskripsi, status
       FROM acara_pernikahan WHERE id = $1`,
      [id],
    );

    if (existing.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Acara tidak ditemukan');
    }

    const cur = existing.rows[0];
    if (req.body.tanggal !== undefined && isDateBeforeToday(req.body.tanggal)) {
      throw new AppError(400, 'INVALID_DATE', 'Tanggal acara tidak boleh sebelum hari ini', {
        tanggal: 'Tanggal tidak boleh sebelum hari ini',
      });
    }

    await assertKategoriAndMempelai(req.body.kategoriId, req.body.mempelaiId);

    const result = await query(
      `UPDATE acara_pernikahan
       SET kategori_id = $1,
           mempelai_id = $2,
           nama_acara = $3,
           nama_mempelai = $4,
           tanggal = $5::date,
           waktu = $6::time,
           lokasi = $7,
           alamat = $8,
           deskripsi = $9,
           status = $10,
           updated_at = now()
       WHERE id = $11
       RETURNING id,
                 kategori_id AS "kategoriId",
                 mempelai_id AS "mempelaiId",
                 nama_acara AS "namaAcara",
                 nama_mempelai AS "namaMempelai",
                 TO_CHAR(tanggal, 'YYYY-MM-DD') AS tanggal,
                 waktu::text AS waktu,
                 lokasi,
                 alamat,
                 deskripsi,
                 status,
                 created_at AS "createdAt",
                 updated_at AS "updatedAt"`,
      [
        req.body.kategoriId ?? cur.kategori_id,
        req.body.mempelaiId ?? cur.mempelai_id,
        req.body.namaAcara ?? cur.nama_acara,
        req.body.namaMempelai ?? cur.nama_mempelai,
        req.body.tanggal ?? cur.tanggal,
        req.body.waktu ?? cur.waktu,
        req.body.lokasi ?? cur.lokasi,
        req.body.alamat !== undefined ? req.body.alamat : cur.alamat,
        req.body.deskripsi !== undefined ? req.body.deskripsi : cur.deskripsi,
        req.body.status ?? cur.status,
        id,
      ],
    );

    sendSuccess(res, result.rows[0]);
  } catch (err) {
    next(err);
  }
});

acaraRouter.delete('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID acara tidak valid');
    }

    const existing = await query('SELECT id FROM acara_pernikahan WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Acara tidak ditemukan');
    }

    const hasAttendance = await query('SELECT id FROM kehadiran_tamu WHERE acara_id = $1 LIMIT 1', [
      id,
    ]);

    if (hasAttendance.rows.length > 0) {
      await query(`UPDATE acara_pernikahan SET status = 'ARSIP', updated_at = now() WHERE id = $1`, [
        id,
      ]);
      logAudit({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'ARCHIVE_EVENT',
        targetType: 'acara_pernikahan',
        targetId: id,
      });
      sendSuccess(res, { id, action: 'ARCHIVED', status: 'ARSIP' });
      return;
    }

    await query('DELETE FROM acara_pernikahan WHERE id = $1', [id]);
    logAudit({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'DELETE_EVENT',
      targetType: 'acara_pernikahan',
      targetId: id,
    });
    sendSuccess(res, { id, action: 'DELETED' });
  } catch (err) {
    next(err);
  }
});
