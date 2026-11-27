import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/response.js';

export type UserRole = 'PANITIA' | 'MEMPELAI';

export interface AuthUser {
  id: number;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  tokenType: 'access';
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next(new AppError(401, 'UNAUTHORIZED', 'Access token diperlukan'));
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    next(new AppError(401, 'UNAUTHORIZED', 'Access token tidak valid'));
    return;
  }

  try {
    const decoded = jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload;
    if (decoded.tokenType !== 'access' || !decoded.sub || !decoded.role) {
      next(new AppError(401, 'UNAUTHORIZED', 'Token tidak valid untuk endpoint ini'));
      return;
    }
    const userId = Number(decoded.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      next(new AppError(401, 'UNAUTHORIZED', 'Identitas token tidak valid'));
      return;
    }
    req.user = { id: userId, role: decoded.role };
    next();
  } catch {
    next(new AppError(401, 'UNAUTHORIZED', 'Access token tidak valid atau kedaluwarsa'));
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Autentikasi diperlukan'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'Anda tidak memiliki hak akses untuk fitur ini'));
      return;
    }
    next();
  };
}
