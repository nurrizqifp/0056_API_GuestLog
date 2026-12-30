import { z } from 'zod';

export {
  getTodayLocalIso,
  isDateBeforeToday,
  isTimeBeforeNow,
  isValidIsoDate,
  isValidTime24h,
  parsePagination,
  parsePositiveId,
} from './datePagination.js';

export function normalizeSpaces(value: string): string {
  return value.trim().replace(/ +/g, ' ');
}

export const CONTAINS_DIGIT_REGEX = /\d/;
export const EMAIL_REGEX =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9._%+-]{0,62}[a-zA-Z0-9])?@(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;

const PERSON_NAME_ALLOWED_REGEX = /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ '.,&-]*[A-Za-zÀ-ÿ.]$/;
const PERSON_REPEATED_PUNCT_REGEX = /([.,'&-])\1|(?!\.,)[.,'&-]{2}/;
const STRUCTURED_TITLE_ALLOWED_REGEX = /^[A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9 .,'&/():#-]*$/;
const ADDRESS_ALLOWED_REGEX = /^[A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9 .,'&/():#\r\n-]*$/;

export function hasMinLetters(value: string, min = 2): boolean {
  const matches = value.match(/[A-Za-zÀ-ÿ]/g);
  return (matches?.length ?? 0) >= min;
}

export function countLetters(value: string): number {
  return value.match(/[A-Za-zÀ-ÿ]/g)?.length ?? 0;
}

export function countDigits(value: string): number {
  return value.match(/\d/g)?.length ?? 0;
}

export function passwordSchema() {
  return z
    .string({ required_error: 'Kata sandi wajib diisi' })
    .min(8, 'Kata sandi minimal 8 karakter')
    .max(72, 'Kata sandi maksimal 72 karakter')
    .refine((val) => !/\s/.test(val), 'Kata sandi tidak boleh mengandung spasi');
}

export function loginPasswordSchema() {
  return z
    .string({ required_error: 'Kata sandi wajib diisi' })
    .refine((val) => val.trim().length > 0, 'Kata sandi wajib diisi');
}

export function personNameSchema(label: string, minLen: number, maxLen: number) {
  return z
    .string({ required_error: `${label} wajib diisi` })
    .trim()
    .min(1, `${label} wajib diisi`)
    .transform(normalizeSpaces)
    .superRefine((val, ctx) => {
      if (CONTAINS_DIGIT_REGEX.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} tidak boleh mengandung angka`,
        });
        return;
      }
      if (val.length < minLen) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} minimal ${minLen} karakter`,
        });
        return;
      }
      if (val.length > maxLen) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} maksimal ${maxLen} karakter`,
        });
        return;
      }
      if (!hasMinLetters(val, 2)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} harus mengandung minimal 2 huruf`,
        });
        return;
      }
      if (
        !PERSON_NAME_ALLOWED_REGEX.test(val) ||
        PERSON_REPEATED_PUNCT_REGEX.test(val) ||
        /[\t\r\n]/.test(val)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} hanya boleh berisi huruf dan tanda baca nama yang wajar`,
        });
      }
    });
}

export function strictEmailSchema() {
  return z
    .string({ required_error: 'Email wajib diisi' })
    .trim()
    .toLowerCase()
    .min(1, 'Email wajib diisi')
    .max(100, 'Email maksimal 100 karakter')
    .superRefine((val, ctx) => {
      if (val.includes('..') || !EMAIL_REGEX.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Format email tidak valid',
        });
        return;
      }
      const [localPart = '', domain = ''] = val.split('@');
      if (!/[a-zA-Z]/.test(localPart)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Bagian nama email (sebelum @) harus mengandung huruf',
        });
        return;
      }
      const lastDotIdx = domain.lastIndexOf('.');
      const domainBody = lastDotIdx >= 0 ? domain.slice(0, lastDotIdx) : domain;
      if (!/[a-zA-Z]/.test(domainBody)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Domain email harus mengandung huruf',
        });
      }
    });
}

export function structuredTitleSchema(
  label: string,
  minLen: number,
  maxLen: number,
  requireLettersGteDigits = true,
) {
  return z
    .string({ required_error: `${label} wajib diisi` })
    .trim()
    .min(1, `${label} wajib diisi`)
    .transform(normalizeSpaces)
    .superRefine((val, ctx) => {
      if (/[<>]/.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} tidak boleh mengandung karakter < atau >`,
        });
        return;
      }
      if (val.length < minLen) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} minimal ${minLen} karakter`,
        });
        return;
      }
      if (val.length > maxLen) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} maksimal ${maxLen} karakter`,
        });
        return;
      }
      if (!STRUCTURED_TITLE_ALLOWED_REGEX.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} mengandung karakter yang tidak valid`,
        });
        return;
      }
      if (!hasMinLetters(val, 2)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} harus mengandung minimal 2 huruf`,
        });
        return;
      }
      if (requireLettersGteDigits && countLetters(val) < countDigits(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} tidak boleh didominasi angka`,
        });
      }
    });
}

export function isStructuredIndonesianAddress(value: string): boolean {
  const parts = value
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length < 4) return false;
  const provincePart = parts[parts.length - 1];
  const regencyPart = parts[parts.length - 2];
  const districtRaw = parts[parts.length - 3];
  if (!/^Kec\.\s+/i.test(districtRaw)) return false;
  const districtPart = districtRaw.replace(/^Kec\.\s+/i, '').trim();
  const villagePart = parts.slice(0, parts.length - 3).join(', ').trim();
  return (
    hasMinLetters(villagePart, 2) &&
    hasMinLetters(districtPart, 2) &&
    hasMinLetters(regencyPart, 2) &&
    hasMinLetters(provincePart, 2)
  );
}

export function requiredAddressSchema(label: string, maxLen: number) {
  return z
    .string({ required_error: `${label} wajib dipilih hingga Kelurahan / Desa` })
    .trim()
    .min(1, `${label} wajib dipilih hingga Kelurahan / Desa`)
    .transform(normalizeSpaces)
    .superRefine((val, ctx) => {
      if (/[<>]/.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} tidak boleh mengandung karakter < atau >`,
        });
        return;
      }
      if (val.length > maxLen) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} maksimal ${maxLen} karakter`,
        });
        return;
      }
      if (!ADDRESS_ALLOWED_REGEX.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} mengandung karakter yang tidak valid`,
        });
        return;
      }
      if (!hasMinLetters(val, 2)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} harus mengandung minimal 2 huruf`,
        });
        return;
      }
      if (!isStructuredIndonesianAddress(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} harus berformat wilayah resmi (Kelurahan/Desa, Kec. Kecamatan, Kabupaten/Kota, Provinsi)`,
        });
      }
    });
}

export function meaningfulTextSchema(
  label: string,
  minLen: number,
  maxLen: number,
  minLetters = 2,
) {
  return z
    .string({ required_error: `${label} wajib diisi` })
    .trim()
    .min(1, `${label} wajib diisi`)
    .superRefine((val, ctx) => {
      if (/[<>]/.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} tidak boleh mengandung karakter < atau >`,
        });
        return;
      }
      if (val.length < minLen) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} minimal ${minLen} karakter`,
        });
        return;
      }
      if (val.length > maxLen) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} maksimal ${maxLen} karakter`,
        });
        return;
      }
      if (!hasMinLetters(val, minLetters)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} harus mengandung minimal ${minLetters} huruf`,
        });
      }
    });
}

export function optionalMeaningfulTextSchema(label: string, maxLen: number) {
  return z
    .string()
    .trim()
    .transform((val) => (val.length === 0 ? null : val))
    .nullable()
    .optional()
    .superRefine((val, ctx) => {
      if (val === null || val === undefined) return;
      if (/[<>]/.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} tidak boleh mengandung karakter < atau >`,
        });
        return;
      }
      if (val.length > maxLen) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} maksimal ${maxLen} karakter`,
        });
        return;
      }
      if (!hasMinLetters(val, 2)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} harus mengandung minimal 2 huruf`,
        });
      }
    });
}
