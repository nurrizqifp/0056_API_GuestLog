import { Router } from 'express';
import { query } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { AppError, sendSuccess } from '../../utils/response.js';
import { parsePositiveId } from '../../utils/validators.js';

export const kategoriRouter = Router();

kategoriRouter.use(requireAuth, requireRole('PANITIA'));

// Kategori dikunci hanya 2 pilihan tetap: Akad dan Resepsi (D-15)
kategoriRouter.get('/', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT k.id,
              k.nama_kategori AS "namaKategori",
              k.deskripsi,
              COUNT(a.id)::int AS "jumlahAcara",
              k.created_at AS "createdAt",
              k.updated_at AS "updatedAt"
       FROM kategori_acara k
       LEFT JOIN acara_pernikahan a ON a.kategori_id = k.id
       WHERE k.nama_kategori IN ('Akad', 'Resepsi')
       GROUP BY k.id
       ORDER BY CASE k.nama_kategori
         WHEN 'Akad' THEN 1
         WHEN 'Resepsi' THEN 2
         ELSE 3
       END`,
    );

    sendSuccess(res, result.rows);
  } catch (err) {
    next(err);
  }
});

kategoriRouter.get('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'kategori');

    const result = await query(
      `SELECT k.id,
              k.nama_kategori AS "namaKategori",
              k.deskripsi,
              COUNT(a.id)::int AS "jumlahAcara",
              k.created_at AS "createdAt",
              k.updated_at AS "updatedAt"
       FROM kategori_acara k
       LEFT JOIN acara_pernikahan a ON a.kategori_id = k.id
       WHERE k.id = $1 AND k.nama_kategori IN ('Akad', 'Resepsi')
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
