import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';
import { sendError } from '../utils/response.js';

// G-13: 5 pengajuan kehadiran / IP / jam
export const submitKehadiranLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req: Request, res: Response) => {
    sendError(
      res,
      429,
      'RATE_LIMIT_EXCEEDED',
      'Terlalu banyak pengajuan kehadiran dari IP ini. Coba lagi dalam 1 jam.',
    );
  },
});

// G-13: 20 percobaan kode konfirmasi / IP / jam
export const kodeKonfirmasiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req: Request, res: Response) => {
    sendError(
      res,
      429,
      'RATE_LIMIT_EXCEEDED',
      'Terlalu banyak percobaan kode konfirmasi. Coba lagi dalam 1 jam.',
    );
  },
});

// G-13: Login gagal 5x / email / 15 menit (percobaan ke-6 -> 429)
interface AttemptWindow {
  count: number;
  resetAt: number;
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const loginFailures = new Map<string, AttemptWindow>();

export function assertLoginNotRateLimited(email: string): void {
  const key = email.trim().toLowerCase();
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry) return;

  if (now >= entry.resetAt) {
    loginFailures.delete(key);
    return;
  }

  if (entry.count >= MAX_FAILED_LOGINS) {
    const err = new Error('Terlalu banyak percobaan login gagal. Coba lagi dalam 15 menit.');
    (err as { statusCode?: number }).statusCode = 429;
    throw err;
  }
}

export function recordLoginFailure(email: string): void {
  const key = email.trim().toLowerCase();
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || now >= entry.resetAt) {
    loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(email: string): void {
  loginFailures.delete(email.trim().toLowerCase());
}

export function resetAllLoginRateLimits(): void {
  loginFailures.clear();
}
