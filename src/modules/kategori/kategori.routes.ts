import { Router } from 'express';
import { query } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { AppError, sendSuccess } from '../../utils/response.js';
import { createKategoriSchema, updateKategoriSchema } from './kategori.schema.js';

export const kategoriRouter = Router();

kategoriRouter.use(requireAuth, requireRole('PANITIA'));

kategoriRouter.get('/', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = (page - 1) * limit;

    const params: unknown[] = [];
    let where = '';
    if (q) {
      params.push(`%${q}%`);
      where = `WHERE k.nama_kategori ILIKE $1`;
    }

    params.push(limit, offset);
    const limitIdx = params.length - 1;
    const offsetIdx = params.length;

    const result = await query(
      `SELECT k.id,
              k.nama_kategori AS "namaKategori",
              k.deskripsi,
              COUNT(a.id)::int AS "jumlahAcara",
              k.created_at AS "createdAt",
              k.updated_at AS "updatedAt"
       FROM kategori_acara k
       LEFT JOIN acara_pernikahan a ON a.kategori_id = k.id
       ${where}
       GROUP BY k.id
       ORDER BY k.nama_kategori ASC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      params,
    );

    sendSuccess(res, result.rows);
  } catch (err) {
    next(err);
  }
});

kategoriRouter.post('/', validateBody(createKategoriSchema), async (req, res, next) => {
  try {
    const { namaKategori, deskripsi } = req.body;
    const dup = await query('SELECT id FROM kategori_acara WHERE LOWER(nama_kategori) = LOWER($1)', [
      namaKategori,
    ]);
    if (dup.rows.length > 0) {
      throw new AppError(409, 'CATEGORY_EXISTS', 'Nama kategori sudah digunakan', {
        namaKategori: 'Nama kategori sudah ada',
      });
    }

    const result = await query(
      `INSERT INTO kategori_acara (nama_kategori, deskripsi)
       VALUES ($1, $2)
       RETURNING id, nama_kategori AS "namaKategori", deskripsi, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [namaKategori, deskripsi ?? null],
    );

    sendSuccess(res, { ...result.rows[0], jumlahAcara: 0 }, 201);
  } catch (err) {
    next(err);
  }
});

kategoriRouter.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID kategori tidak valid');
    }

    const result = await query(
      `SELECT k.id,
              k.nama_kategori AS "namaKategori",
              k.deskripsi,
              COUNT(a.id)::int AS "jumlahAcara",
              k.created_at AS "createdAt",
              k.updated_at AS "updatedAt"
       FROM kategori_acara k
       LEFT JOIN acara_pernikahan a ON a.kategori_id = k.id
       WHERE k.id = $1
       GROUP BY k.id`,
      [id],
    );

    if (result.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Kategori tidak ditemukan');
    }

    sendSuccess(res, result.rows[0]);
  } catch (err) {
    next(err);
  }
});

kategoriRouter.put('/:id', validateBody(updateKategoriSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID kategori tidak valid');
    }

    const existing = await query<{ id: number; nama_kategori: string; deskripsi: string | null }>(
      'SELECT id, nama_kategori, deskripsi FROM kategori_acara WHERE id = $1',
      [id],
    );
    if (existing.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Kategori tidak ditemukan');
    }

    const nextNama = req.body.namaKategori ?? existing.rows[0].nama_kategori;
    const nextDeskripsi =
      req.body.deskripsi !== undefined ? req.body.deskripsi : existing.rows[0].deskripsi;

    if (req.body.namaKategori) {
      const dup = await query(
        'SELECT id FROM kategori_acara WHERE LOWER(nama_kategori) = LOWER($1) AND id <> $2',
        [nextNama, id],
      );
      if (dup.rows.length > 0) {
        throw new AppError(409, 'CATEGORY_EXISTS', 'Nama kategori sudah digunakan', {
          namaKategori: 'Nama kategori sudah ada',
        });
      }
    }

    const result = await query(
      `UPDATE kategori_acara
       SET nama_kategori = $1, deskripsi = $2, updated_at = now()
       WHERE id = $3
       RETURNING id, nama_kategori AS "namaKategori", deskripsi, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [nextNama, nextDeskripsi, id],
    );

    sendSuccess(res, result.rows[0]);
  } catch (err) {
    next(err);
  }
});

kategoriRouter.delete('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'INVALID_ID', 'ID kategori tidak valid');
    }

    const existing = await query('SELECT id FROM kategori_acara WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Kategori tidak ditemukan');
    }

    const used = await query('SELECT id FROM acara_pernikahan WHERE kategori_id = $1 LIMIT 1', [id]);
    if (used.rows.length > 0) {
      throw new AppError(409, 'CATEGORY_IN_USE', 'Kategori masih digunakan oleh acara pernikahan');
    }

    await query('DELETE FROM kategori_acara WHERE id = $1', [id]);
    sendSuccess(res, { id, deleted: true });
  } catch (err) {
    next(err);
  }
});
