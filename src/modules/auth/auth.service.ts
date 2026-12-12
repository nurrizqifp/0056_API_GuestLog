import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { query } from '../../db/pool.js';
import {
  assertLoginNotRateLimited,
  clearLoginFailures,
  recordLoginFailure,
} from '../../middleware/rateLimit.js';
import { AppError } from '../../utils/response.js';
import { UserRole } from '../../middleware/auth.js';

interface UserRow {
  id: number;
  nama: string;
  email: string;
  password_hash: string;
  role: UserRole;
  status: 'MENUNGGU_AKTIVASI' | 'AKTIF' | 'NONAKTIF';
}

interface RefreshTokenRow {
  id: number;
  user_id: number;
  token_hash: string;
  expires_at: Date;
  revoked_at: Date | null;
}

interface RefreshJwtPayload {
  sub: string;
  jti: string;
  tokenType: 'refresh';
}

const MAX_ACTIVE_SESSIONS = 3;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function signAccessToken(userId: number, role: UserRole): string {
  return jwt.sign({ sub: String(userId), role, tokenType: 'access' }, env.jwtAccessSecret, {
    expiresIn: '15m',
  });
}

function signRefreshToken(userId: number): string {
  const jti = crypto.randomBytes(16).toString('hex');
  return jwt.sign({ sub: String(userId), jti, tokenType: 'refresh' }, env.jwtRefreshSecret, {
    expiresIn: '7d',
  });
}

async function enforceMaxSessions(userId: number): Promise<void> {
  const active = await query<{ id: number }>(
    `SELECT id
     FROM refresh_tokens
     WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
     ORDER BY created_at ASC`,
    [userId],
  );

  if (active.rows.length >= MAX_ACTIVE_SESSIONS) {
    const excessCount = active.rows.length - MAX_ACTIVE_SESSIONS + 1;
    const idsToRevoke = active.rows.slice(0, excessCount).map((r) => r.id);
    await query(
      `UPDATE refresh_tokens SET revoked_at = now() WHERE id = ANY($1::int[])`,
      [idsToRevoke],
    );
  }
}

export async function registerMempelai(input: {
  nama: string;
  email: string;
  password: string;
}) {
  const existing = await query<{ id: number }>('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [
    input.email,
  ]);
  if (existing.rows.length > 0) {
    throw new AppError(409, 'EMAIL_EXISTS', 'Email sudah terdaftar', {
      email: 'Email sudah digunakan',
    });
  }

  const passwordHash = await bcrypt.hash(input.password, 10);
  const result = await query<{
    id: number;
    nama: string;
    email: string;
    role: UserRole;
    status: string;
  }>(
    `INSERT INTO users (nama, email, password_hash, role, status)
     VALUES ($1, $2, $3, 'MEMPELAI', 'MENUNGGU_AKTIVASI')
     RETURNING id, nama, email, role, status`,
    [input.nama, input.email, passwordHash],
  );

  return result.rows[0];
}

export async function loginStaff(input: { email: string; password: string }) {
  try {
    assertLoginNotRateLimited(input.email);
  } catch (err) {
    throw new AppError(
      429,
      'RATE_LIMIT_EXCEEDED',
      err instanceof Error ? err.message : 'Terlalu banyak percobaan login gagal',
    );
  }

  const result = await query<UserRow>(
    `SELECT id, nama, email, password_hash, role, status
     FROM users
     WHERE LOWER(email) = LOWER($1)`,
    [input.email],
  );

  const user = result.rows[0];
  const passwordValid = user ? await bcrypt.compare(input.password, user.password_hash) : false;

  if (!user || !passwordValid || user.status !== 'AKTIF') {
    recordLoginFailure(input.email);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau kata sandi salah, atau akun belum aktif');
  }

  clearLoginFailures(input.email);
  await enforceMaxSessions(user.id);

  const accessToken = signAccessToken(user.id, user.role);
  const refreshToken = signRefreshToken(user.id);
  const tokenHash = sha256Hex(refreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS);

  await query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [user.id, tokenHash, expiresAt],
  );

  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      nama: user.nama,
      email: user.email,
      role: user.role,
      status: user.status,
    },
  };
}

export async function rotateRefreshToken(refreshToken: string) {
  let decoded: RefreshJwtPayload;
  try {
    decoded = jwt.verify(refreshToken, env.jwtRefreshSecret) as RefreshJwtPayload;
  } catch {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token tidak valid atau kedaluwarsa');
  }

  if (decoded.tokenType !== 'refresh' || !decoded.sub) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Token bukan refresh token');
  }

  const tokenHash = sha256Hex(refreshToken);
  const tokenRes = await query<RefreshTokenRow>(
    `SELECT id, user_id, token_hash, expires_at, revoked_at
     FROM refresh_tokens
     WHERE token_hash = $1`,
    [tokenHash],
  );

  const stored = tokenRes.rows[0];
  if (!stored || stored.revoked_at !== null || new Date(stored.expires_at) <= new Date()) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token sudah dicabut atau kedaluwarsa');
  }

  const userRes = await query<{ id: number; role: UserRole; status: string }>(
    `SELECT id, role, status FROM users WHERE id = $1`,
    [stored.user_id],
  );
  const user = userRes.rows[0];
  if (!user || user.status !== 'AKTIF') {
    await query(`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [
      stored.user_id,
    ]);
    throw new AppError(401, 'ACCOUNT_INACTIVE', 'Akun tidak aktif');
  }

  // Revoke old token (rotation)
  await query(`UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1`, [stored.id]);

  const newAccessToken = signAccessToken(user.id, user.role);
  const newRefreshToken = signRefreshToken(user.id);
  const newHash = sha256Hex(newRefreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS);

  await query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [user.id, newHash, expiresAt],
  );

  return {
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
  };
}

export async function logoutStaff(userId: number, refreshToken?: string): Promise<void> {
  if (refreshToken) {
    const tokenHash = sha256Hex(refreshToken);
    await query(
      `UPDATE refresh_tokens
       SET revoked_at = now()
       WHERE user_id = $1 AND token_hash = $2 AND revoked_at IS NULL`,
      [userId, tokenHash],
    );
  } else {
    await query(
      `UPDATE refresh_tokens
       SET revoked_at = now()
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId],
    );
  }
}
