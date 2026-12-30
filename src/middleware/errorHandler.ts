import { NextFunction, Request, Response } from 'express';
import { MulterError } from 'multer';
import { ZodError } from 'zod';
import { AppError, sendError } from '../utils/response.js';
import { logError } from '../utils/logger.js';

export function notFoundHandler(_req: Request, res: Response): Response {
  return sendError(res, 404, 'NOT_FOUND', 'Endpoint tidak ditemukan');
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): Response {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.code, err.message, err.fields);
  }

  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.join('.') || 'body';
      if (!fields[key]) {
        fields[key] = issue.message;
      }
    }
    return sendError(res, 400, 'VALIDATION_ERROR', 'Data permintaan tidak valid', fields);
  }

  if (err instanceof MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return sendError(res, 400, 'FILE_TOO_LARGE', 'Ukuran berkas maksimal 2 MB', {
        bukti: 'Ukuran berkas melebihi 2 MB',
      });
    }
    return sendError(res, 400, 'UPLOAD_ERROR', 'Gagal memproses unggahan berkas');
  }

  if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: number }).status === 400 &&
    'body' in err
  ) {
    return sendError(res, 400, 'INVALID_JSON', 'Format JSON pada body permintaan tidak valid');
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    (err as { type?: string }).type === 'entity.too.large'
  ) {
    return sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'Ukuran body permintaan melebihi batas');
  }

  // PostgreSQL unique violation / FK violation fallback
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const pgCode = (err as { code?: string }).code;
    if (pgCode === '23505') {
      return sendError(res, 409, 'CONFLICT', 'Data sudah ada (duplikat)');
    }
    if (pgCode === '23503') {
      return sendError(res, 409, 'CONFLICT', 'Data masih berelasi dengan entitas lain');
    }
    if (pgCode === '22007' || pgCode === '22008' || pgCode === '22P02' || pgCode === '22001') {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Format atau panjang data tidak valid');
    }
  }

  logError('Unhandled server error', {
    error: err instanceof Error ? err.message : String(err),
  });
  return sendError(res, 500, 'INTERNAL_ERROR', 'Terjadi kesalahan pada server');
}
