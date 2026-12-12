import { z } from 'zod';
import {
  isValidIsoDate,
  isValidTime24h,
  optionalAddressSchema,
  optionalMeaningfulTextSchema,
  personNameSchema,
  structuredTitleSchema,
} from '../../utils/validators.js';

export const createAcaraSchema = z.object({
  kategoriId: z
    .number({ required_error: 'Kategori wajib dipilih', invalid_type_error: 'Kategori tidak valid' })
    .int('Kategori tidak valid')
    .positive('Kategori tidak valid'),
  mempelaiId: z
    .number({ required_error: 'Mempelai wajib dipilih', invalid_type_error: 'Mempelai tidak valid' })
    .int('Mempelai tidak valid')
    .positive('Mempelai tidak valid'),
  namaAcara: structuredTitleSchema('Nama acara', 3, 80),
  namaMempelai: personNameSchema('Nama mempelai', 3, 100),
  tanggal: z
    .string({ required_error: 'Tanggal wajib diisi' })
    .trim()
    .refine(isValidIsoDate, 'Tanggal tidak valid (gunakan format YYYY-MM-DD)'),
  waktu: z
    .string({ required_error: 'Waktu wajib diisi' })
    .trim()
    .refine(isValidTime24h, 'Waktu tidak valid (gunakan format HH:mm 24 jam)'),
  lokasi: structuredTitleSchema('Lokasi', 3, 100),
  alamat: optionalAddressSchema('Alamat', 200),
  deskripsi: optionalMeaningfulTextSchema('Deskripsi', 250),
});

export const updateAcaraSchema = createAcaraSchema
  .extend({
    status: z.enum(['AKTIF', 'ARSIP'], { message: 'Status acara tidak valid' }).optional(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Minimal satu field harus diperbarui',
  });
