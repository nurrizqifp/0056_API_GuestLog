import bcrypt from 'bcryptjs';
import { query } from '../../db/pool.js';
import { logAudit } from '../../utils/logger.js';
import { AppError } from '../../utils/response.js';
import { parsePagination } from '../../utils/validators.js';

const USER_SELECT_COLS = `id, nama, email, role, status, created_at AS "createdAt", updated_at AS "updatedAt"`;

export async function listMempelaiUsers(rawQuery: Record<string, unknown>) {
  const q = typeof rawQuery.q === 'string' ? rawQuery.q.trim() : '';
  const status = typeof rawQuery.status === 'string' ? rawQuery.status.trim() : '';
  const { limit, offset } = parsePagination(rawQuery);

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
    `SELECT ${USER_SELECT_COLS}
     FROM users
     ${where}
     ORDER BY created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );

  return result.rows;
}

export async function createMempelaiUser(input: {
  nama: string;
  email: string;
  password: string;
}) {
  const dup = await query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [input.email]);
  if (dup.rows.length > 0) {
    throw new AppError(409, 'EMAIL_EXISTS', 'Email sudah terdaftar', {
      email: 'Email sudah digunakan',
    });
  }

  const passwordHash = await bcrypt.hash(input.password, 10);
  const result = await query(
    `INSERT INTO users (nama, email, password_hash, role, status)
     VALUES ($1, $2, $3, 'MEMPELAI', 'AKTIF')
     RETURNING ${USER_SELECT_COLS}`,
    [input.nama, input.email, passwordHash],
  );

  return result.rows[0];
}

export async function getMempelaiUserById(id: number) {
  const result = await query(`SELECT ${USER_SELECT_COLS} FROM users WHERE id = $1`, [id]);

  if (result.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Pengguna tidak ditemukan');
  }
  if (result.rows[0].role !== 'MEMPELAI') {
    throw new AppError(403, 'FORBIDDEN', 'Hanya akun Mempelai yang dapat diakses lewat endpoint ini');
  }

  return result.rows[0];
}

export async function updateMempelaiUser(
  id: number,
  actorId: number,
  body: { nama?: string; email?: string; status?: string },
) {
  if (id === actorId) {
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

  if (body.email && body.email.toLowerCase() !== target.email.toLowerCase()) {
    const dup = await query('SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2', [
      body.email,
      id,
    ]);
    if (dup.rows.length > 0) {
      throw new AppError(409, 'EMAIL_EXISTS', 'Email sudah terdaftar', {
        email: 'Email sudah digunakan',
      });
    }
  }

  const nextNama = body.nama ?? target.nama;
  const nextEmail = body.email ?? target.email;
  const nextStatus = body.status ?? target.status;

  const updated = await query(
    `UPDATE users
     SET nama = $1, email = $2, status = $3, updated_at = now()
     WHERE id = $4
     RETURNING ${USER_SELECT_COLS}`,
    [nextNama, nextEmail, nextStatus, id],
  );

  // REQ-PGN-003: Status -> NONAKTIF mencabut semua refresh token akun tersebut
  if (nextStatus === 'NONAKTIF') {
    await query(
      `UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
      [id],
    );
  }

  return updated.rows[0];
}

export async function deleteMempelaiUser(id: number, actor: { id: number; role: string }) {
  if (id === actor.id) {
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
    actorId: actor.id,
    actorRole: actor.role,
    action: 'DELETE_USER',
    targetType: 'users',
    targetId: id,
  });

  return { id, deleted: true };
}
