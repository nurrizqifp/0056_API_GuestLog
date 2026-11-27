import { z } from 'zod';

export const registerSchema = z.object({
  nama: z
    .string({ required_error: 'Nama wajib diisi' })
    .trim()
    .min(1, 'Nama wajib diisi')
    .max(60, 'Nama maksimal 60 karakter'),
  email: z
    .string({ required_error: 'Email wajib diisi' })
    .trim()
    .toLowerCase()
    .email('Format email tidak valid')
    .max(100, 'Email maksimal 100 karakter'),
  password: z
    .string({ required_error: 'Kata sandi wajib diisi' })
    .min(8, 'Kata sandi minimal 8 karakter')
    .max(72, 'Kata sandi maksimal 72 karakter'),
});

export const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email wajib diisi' })
    .trim()
    .toLowerCase()
    .email('Format email tidak valid'),
  password: z.string({ required_error: 'Kata sandi wajib diisi' }).min(1, 'Kata sandi wajib diisi'),
});

export const refreshSchema = z.object({
  refreshToken: z
    .string({ required_error: 'Refresh token wajib diisi' })
    .min(1, 'Refresh token wajib diisi'),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});
