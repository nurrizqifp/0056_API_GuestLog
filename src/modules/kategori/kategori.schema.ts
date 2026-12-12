import { z } from 'zod';
import { categoryNameSchema, optionalMeaningfulTextSchema } from '../../utils/validators.js';

export const createKategoriSchema = z.object({
  namaKategori: categoryNameSchema(),
  deskripsi: optionalMeaningfulTextSchema('Deskripsi', 150),
});

export const updateKategoriSchema = createKategoriSchema.partial().refine(
  (data) => data.namaKategori !== undefined || data.deskripsi !== undefined,
  { message: 'Minimal satu field harus diperbarui' },
);
