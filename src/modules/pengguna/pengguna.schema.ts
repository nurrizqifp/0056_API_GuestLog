import { z } from 'zod';
import {
  passwordSchema,
  personNameSchema,
  strictEmailSchema,
} from '../../utils/validators.js';

export const createPenggunaSchema = z.object({
  nama: personNameSchema('Nama', 2, 60),
  email: strictEmailSchema(),
  password: passwordSchema(),
});

export const updatePenggunaSchema = z
  .object({
    nama: personNameSchema('Nama', 2, 60).optional(),
    email: strictEmailSchema().optional(),
    status: z
      .enum(['MENUNGGU_AKTIVASI', 'AKTIF', 'NONAKTIF'], {
        message: 'Status akun tidak valid',
      })
      .optional(),
  })
  .refine(
    (data) => data.nama !== undefined || data.email !== undefined || data.status !== undefined,
    { message: 'Minimal satu field harus diperbarui' },
  );
