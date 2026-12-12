import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { query } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { logAudit } from '../../utils/logger.js';
import { AppError, sendSuccess } from '../../utils/response.js';
import { parsePagination, parsePositiveId } from '../../utils/validators.js';
import { createPenggunaSchema, updatePenggunaSchema } from './pengguna.schema.js';

export const penggunaRouter = Router();

penggunaRouter.use(requireAuth, requireRole('PANITIA'));

penggunaRouter.get('/', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const { limit, offset } = parsePagination(req.query as Record<string, unknown>);

    const conditions: string[] = ["role = 'MEMPELAI'"];
    const params: unknown[] = [];

    if (status) {
      if (!['MENUNGGU_AKTIVASI', 'AKTIF', 'NONAKTIF'].includes(status)) {
        throw new AppError(400, 'INVALID_STATUS', 'Filter status tidak valid');
      }
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }

    if (q) {
      params.push(`%${q}%`);
      conditions.push(`(nama ILIKE $${params.length} OR email ILIKE $${params.length})`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit, offset);

    const result = await query(
      `SELECT id, nama, email, role, status, created_at AS "createdAt", updated_at AS "updatedAt"
       FROM users
       ${where}
       ORDER BY created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    sendSuccess(res, result.rows);
  } catch (err) {
    next(err);
  }
});

penggunaRouter.post('/', validateBody(createPenggunaSchema), async (req, res, next) => {
  try {
    const { nama, email, password } = req.body;
    const dup = await query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [email]);
    if (dup.rows.length > 0) {
      throw new AppError(409, 'EMAIL_EXISTS', 'Email sudah terdaftar', {
        email: 'Email sudah digunakan',
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await query(
      `INSERT INTO users (nama, email, password_hash, role, status)
       VALUES ($1, $2, $3, 'MEMPELAI', 'AKTIF')
       RETURNING id, nama, email, role, status, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [nama, email, passwordHash],
    );

    sendSuccess(res, result.rows[0], 201);
  } catch (err) {
    next(err);
  }
});

penggunaRouter.get('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'pengguna');

    const result = await query(
      `SELECT id, nama, email, role, status, created_at AS "createdAt", updated_at AS "updatedAt"
       FROM users
       WHERE id = $1`,
      [id],
    );

    if (result.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Pengguna tidak ditemukan');
    }
    if (result.rows[0].role !== 'MEMPELAI') {
      throw new AppError(403, 'FORBIDDEN', 'Hanya akun Mempelai yang dapat diakses lewat endpoint ini');
    }

    sendSuccess(res, result.rows[0]);
  } catch (err) {
    next(err);
  }
});

penggunaRouter.put('/:id', validateBody(updatePenggunaSchema), async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'pengguna');

    if (id === req.user!.id) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Anda tidak dapat mengubah atau menonaktifkan akun Anda sendiri',
      );
    }

    const existing = await query<{
      id: number;
      nama: string;
      email: string;
      role: string;
      status: string;
    }>('SELECT id, nama, email, role, status FROM users WHERE id = $1', [id]);

    if (existing.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Pengguna tidak ditemukan');
    }

    const target = existing.rows[0];
    if (target.role !== 'MEMPELAI') {
      throw new AppError(403, 'FORBIDDEN', 'Hanya akun Mempelai yang dapat dikelola lewat endpoint ini');
    }

    if (req.body.email && req.body.email.toLowerCase() !== target.email.toLowerCase()) {
      const dup = await query('SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2', [
        req.body.email,
        id,
      ]);
      if (dup.rows.length > 0) {
        throw new AppError(409, 'EMAIL_EXISTS', 'Email sudah terdaftar', {
          email: 'Email sudah digunakan',
        });
      }
    }

    const nextNama = req.body.nama ?? target.nama;
    const nextEmail = req.body.email ?? target.email;
    const nextStatus = req.body.status ?? target.status;

    const updated = await query(
      `UPDATE users
       SET nama = $1, email = $2, status = $3, updated_at = now()
       WHERE id = $4
       RETURNING id, nama, email, role, status, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [nextNama, nextEmail, nextStatus, id],
    );

    // REQ-PGN-003: Status -> NONAKTIF mencabut semua refresh token akun tersebut
    if (nextStatus === 'NONAKTIF') {
      await query(
        `UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
        [id],
      );
    }

    sendSuccess(res, updated.rows[0]);
  } catch (err) {
    next(err);
  }
});

penggunaRouter.delete('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'pengguna');

    if (id === req.user!.id) {
      throw new AppError(403, 'FORBIDDEN', 'Anda tidak dapat menghapus akun Anda sendiri');
    }

    const existing = await query<{ id: number; role: string }>(
      'SELECT id, role FROM users WHERE id = $1',
      [id],
    );
    if (existing.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Pengguna tidak ditemukan');
    }
    if (existing.rows[0].role !== 'MEMPELAI') {
      throw new AppError(403, 'FORBIDDEN', 'Akun Panitia tidak dapat dihapus melalui API');
    }

    const hasAcara = await query('SELECT id FROM acara_pernikahan WHERE mempelai_id = $1 LIMIT 1', [
      id,
    ]);
    if (hasAcara.rows.length > 0) {
      throw new AppError(
        409,
        'USER_HAS_EVENTS',
        'Akun yang memiliki acara tidak dapat dihapus, silakan nonaktifkan akun',
      );
    }

    await query('DELETE FROM users WHERE id = $1', [id]);
    logAudit({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'DELETE_USER',
      targetType: 'users',
      targetId: id,
    });

    sendSuccess(res, { id, deleted: true });
  } catch (err) {
    next(err);
  }
});
