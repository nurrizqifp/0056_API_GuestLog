import { z } from 'zod';
import {
  hasMinLetters,
  meaningfulTextSchema,
  personNameSchema,
} from '../../utils/validators.js';

export const submitKehadiranSchema = z
  .object({
    acaraId: z.coerce
      .number({ required_error: 'Acara wajib dipilih', invalid_type_error: 'Acara tidak valid' })
      .int('Acara tidak valid')
      .positive('Acara tidak valid'),
    namaTamu: personNameSchema('Nama tamu', 3, 60),
    statusHadir: z.enum(['HADIR', 'TIDAK_HADIR'], {
      message: 'Status hadir harus HADIR atau TIDAK_HADIR',
    }),
    jumlahOrang: z.coerce
      .number({
        required_error: 'Jumlah orang wajib diisi',
        invalid_type_error: 'Jumlah orang harus berupa angka',
      })
      .int('Jumlah orang harus berupa bilangan bulat')
      .min(1, 'Jumlah orang minimal 1')
      .max(10, 'Jumlah orang maksimal 10'),
  })
  .superRefine((data, ctx) => {
    if (data.statusHadir === 'TIDAK_HADIR' && data.jumlahOrang > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['jumlahOrang'],
        message: 'Jumlah orang harus 1 jika memilih Tidak hadir',
      });
    }
  });

export const updateKehadiranTamuSchema = z
  .object({
    namaTamu: personNameSchema('Nama tamu', 3, 60).optional(),
    statusHadir: z
      .enum(['HADIR', 'TIDAK_HADIR'], {
        message: 'Status hadir harus HADIR atau TIDAK_HADIR',
      })
      .optional(),
    jumlahOrang: z.coerce
      .number({ invalid_type_error: 'Jumlah orang harus berupa angka' })
      .int('Jumlah orang harus berupa bilangan bulat')
      .min(1, 'Jumlah orang minimal 1')
      .max(10, 'Jumlah orang maksimal 10')
      .optional(),
  })
  .refine(
    (data) =>
      data.namaTamu !== undefined ||
      data.statusHadir !== undefined ||
      data.jumlahOrang !== undefined,
    { message: 'Minimal satu field kehadiran harus diperbarui' },
  )
  .superRefine((data, ctx) => {
    if (data.statusHadir === 'TIDAK_HADIR' && data.jumlahOrang !== undefined && data.jumlahOrang > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['jumlahOrang'],
        message: 'Jumlah orang harus 1 jika memilih Tidak hadir',
      });
    }
  });

export const manualKehadiranSchema = z
  .object({
    namaTamu: personNameSchema('Nama tamu', 3, 60),
    statusHadir: z
      .enum(['HADIR', 'TIDAK_HADIR'], {
        message: 'Status hadir harus HADIR atau TIDAK_HADIR',
      })
      .default('HADIR'),
    jumlahOrang: z.coerce
      .number({
        required_error: 'Jumlah orang wajib diisi',
        invalid_type_error: 'Jumlah orang harus berupa angka',
      })
      .int('Jumlah orang harus berupa bilangan bulat')
      .min(1, 'Jumlah orang minimal 1')
      .max(10, 'Jumlah orang maksimal 10'),
    alasan: meaningfulTextSchema('Catatan input manual', 3, 200),
  })
  .superRefine((data, ctx) => {
    if (data.statusHadir === 'TIDAK_HADIR' && data.jumlahOrang > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['jumlahOrang'],
        message: 'Jumlah orang harus 1 jika memilih Tidak hadir',
      });
    }
  });

export const verifyKehadiranSchema = z
  .object({
    statusVerifikasi: z.enum(['TERVERIFIKASI', 'DITOLAK'], {
      message: 'Status verifikasi tidak valid',
    }),
    alasan: z.string().trim().max(200, 'Alasan maksimal 200 karakter').nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.statusVerifikasi === 'DITOLAK') {
      const reason = data.alasan?.trim() ?? '';
      if (reason.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['alasan'],
          message: 'Alasan penolakan wajib diisi',
        });
        return;
      }
      if (/[<>]/.test(reason)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['alasan'],
          message: 'Alasan penolakan tidak boleh mengandung karakter < atau >',
        });
        return;
      }
      if (reason.length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['alasan'],
          message: 'Alasan penolakan minimal 3 karakter',
        });
        return;
      }
      if (reason.length > 200) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['alasan'],
          message: 'Alasan penolakan maksimal 200 karakter',
        });
        return;
      }
      if (!hasMinLetters(reason, 2)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['alasan'],
          message: 'Alasan penolakan harus mengandung minimal 2 huruf',
        });
      }
    }
  });
