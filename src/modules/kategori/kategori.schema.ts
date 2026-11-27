import { z } from 'zod';

export const createKategoriSchema = z.object({
  namaKategori: z
    .string({ required_error: 'Nama kategori wajib diisi' })
    .trim()
    .min(1, 'Nama kategori wajib diisi')
    .max(30, 'Nama kategori maksimal 30 karakter'),
  deskripsi: z
    .string()
    .trim()
    .max(150, 'Deskripsi maksimal 150 karakter')
    .nullable()
    .optional(),
});

export const updateKategoriSchema = createKategoriSchema.partial().refine(
  (data) => data.namaKategori !== undefined || data.deskripsi !== undefined,
  { message: 'Minimal satu field harus diperbarui' },
);
