import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { logInfo } from '../utils/logger.js';

const REQUEST_ID_REGEX = /^[A-Za-z0-9._-]{1,64}$/;
const GUEST_CODE_PATH_REGEX = /^(\/api\/public\/kehadiran\/)[^/]+/i;

export function redactPath(rawPath: string): string {
  const pathOnly = rawPath.split('?')[0] ?? rawPath;
  return pathOnly.replace(GUEST_CODE_PATH_REGEX, '$1[REDACTED]');
}

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const incomingId = req.header('x-request-id');
  const requestId =
    incomingId && REQUEST_ID_REGEX.test(incomingId) ? incomingId : crypto.randomUUID();
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    logInfo('HTTP request', {
      requestId,
      method: req.method,
      path: redactPath(req.originalUrl || req.url),
      statusCode: res.statusCode,
      durationMs: Date.now() - startedAt,
    });
  });

  next();
}
