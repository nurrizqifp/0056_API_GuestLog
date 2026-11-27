import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
} from './auth.schema.js';
import {
  loginStaff,
  logoutStaff,
  registerMempelai,
  rotateRefreshToken,
} from './auth.service.js';

export const authRouter = Router();

authRouter.post('/register', validateBody(registerSchema), async (req, res, next) => {
  try {
    const user = await registerMempelai(req.body);
    sendSuccess(res, user, 201);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const result = await loginStaff(req.body);
    sendSuccess(res, result, 200);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', validateBody(refreshSchema), async (req, res, next) => {
  try {
    const result = await rotateRefreshToken(req.body.refreshToken);
    sendSuccess(res, result, 200);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, validateBody(logoutSchema), async (req, res, next) => {
  try {
    await logoutStaff(req.user!.id, req.body.refreshToken);
    sendSuccess(res, { message: 'Logout berhasil' }, 200);
  } catch (err) {
    next(err);
  }
});
