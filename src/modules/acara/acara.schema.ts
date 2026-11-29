import { z } from 'zod';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeRegex = /^\d{2}:\d{2}(:\d{2})?$/;

export const createAcaraSchema = z.object({
  kategoriId: z.number({ required_error: 'Kategori wajib dipilih' }).int().positive(),
  mempelaiId: z.number({ required_error: 'Mempelai wajib dipilih' }).int().positive(),
  namaAcara: z
    .string({ required_error: 'Nama acara wajib diisi' })
    .trim()
    .min(1, 'Nama acara wajib diisi')
    .max(80, 'Nama acara maksimal 80 karakter'),
  namaMempelai: z
    .string({ required_error: 'Nama mempelai wajib diisi' })
    .trim()
    .min(1, 'Nama mempelai wajib diisi')
    .max(100, 'Nama mempelai maksimal 100 karakter'),
  tanggal: z
    .string({ required_error: 'Tanggal wajib diisi' })
    .regex(dateRegex, 'Format tanggal harus YYYY-MM-DD'),
  waktu: z
    .string({ required_error: 'Waktu wajib diisi' })
    .regex(timeRegex, 'Format waktu harus HH:mm atau HH:mm:ss'),
  lokasi: z
    .string({ required_error: 'Lokasi wajib diisi' })
    .trim()
    .min(1, 'Lokasi wajib diisi')
    .max(100, 'Lokasi maksimal 100 karakter'),
  alamat: z.string().trim().max(200, 'Alamat maksimal 200 karakter').nullable().optional(),
  deskripsi: z.string().trim().max(250, 'Deskripsi maksimal 250 karakter').nullable().optional(),
});

export const updateAcaraSchema = createAcaraSchema
  .extend({
    status: z.enum(['AKTIF', 'ARSIP']).optional(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Minimal satu field harus diperbarui',
  });
