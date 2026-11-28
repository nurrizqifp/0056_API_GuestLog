import { z } from 'zod';

export const createPenggunaSchema = z.object({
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

export const updatePenggunaSchema = z
  .object({
    nama: z.string().trim().min(1).max(60).optional(),
    email: z.string().trim().toLowerCase().email().max(100).optional(),
    status: z.enum(['MENUNGGU_AKTIVASI', 'AKTIF', 'NONAKTIF']).optional(),
  })
  .refine(
    (data) => data.nama !== undefined || data.email !== undefined || data.status !== undefined,
    { message: 'Minimal satu field harus diperbarui' },
  );
