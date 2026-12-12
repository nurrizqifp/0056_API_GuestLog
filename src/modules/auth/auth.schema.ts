import { z } from 'zod';
import {
  loginPasswordSchema,
  passwordSchema,
  personNameSchema,
  strictEmailSchema,
} from '../../utils/validators.js';

export const registerSchema = z.object({
  nama: personNameSchema('Nama', 2, 60),
  email: strictEmailSchema(),
  password: passwordSchema(),
});

export const loginSchema = z.object({
  email: strictEmailSchema(),
  password: loginPasswordSchema(),
});

export const refreshSchema = z.object({
  refreshToken: z
    .string({ required_error: 'Refresh token wajib diisi' })
    .min(1, 'Refresh token wajib diisi'),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});
