import { z } from 'zod';

export const submitKehadiranSchema = z.object({
  acaraId: z.coerce.number({ required_error: 'Acara wajib dipilih' }).int().positive(),
  namaTamu: z
    .string({ required_error: 'Nama tamu wajib diisi' })
    .trim()
    .min(3, 'Nama tamu minimal 3 karakter')
    .max(60, 'Nama tamu maksimal 60 karakter'),
  statusHadir: z.enum(['HADIR', 'TIDAK_HADIR'], {
    required_error: 'Status hadir wajib dipilih',
  }),
  jumlahOrang: z.coerce
    .number({ required_error: 'Jumlah orang wajib diisi' })
    .int()
    .min(1, 'Jumlah orang minimal 1')
    .max(10, 'Jumlah orang maksimal 10'),
});

export const updateKehadiranTamuSchema = z
  .object({
    namaTamu: z.string().trim().min(3, 'Nama tamu minimal 3 karakter').max(60).optional(),
    statusHadir: z.enum(['HADIR', 'TIDAK_HADIR']).optional(),
    jumlahOrang: z.coerce.number().int().min(1).max(10).optional(),
  })
  .refine(
    (data) =>
      data.namaTamu !== undefined ||
      data.statusHadir !== undefined ||
      data.jumlahOrang !== undefined,
    { message: 'Minimal satu field kehadiran harus diperbarui' },
  );

export const manualKehadiranSchema = z.object({
  namaTamu: z
    .string({ required_error: 'Nama tamu wajib diisi' })
    .trim()
    .min(3, 'Nama tamu minimal 3 karakter')
    .max(60, 'Nama tamu maksimal 60 karakter'),
  statusHadir: z.enum(['HADIR', 'TIDAK_HADIR']).default('HADIR'),
  jumlahOrang: z.coerce.number().int().min(1).max(10),
  alasan: z
    .string({ required_error: 'Catatan input manual wajib diisi' })
    .trim()
    .min(1, 'Catatan input manual wajib diisi')
    .max(200, 'Catatan maksimal 200 karakter'),
});

export const verifyKehadiranSchema = z
  .object({
    statusVerifikasi: z.enum(['TERVERIFIKASI', 'DITOLAK']),
    alasan: z.string().trim().max(200, 'Alasan maksimal 200 karakter').nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.statusVerifikasi === 'DITOLAK' && (!data.alasan || data.alasan.trim().length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['alasan'],
        message: 'Alasan penolakan wajib diisi',
      });
    }
  });
