import { AppError } from './response.js';

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_24H_REGEX = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

export function getTodayLocalIso(): string {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
    today.getDate(),
  ).padStart(2, '0')}`;
}

export function isDateBeforeToday(dateStr: string): boolean {
  return dateStr < getTodayLocalIso();
}

export function isTimeBeforeNow(timeStr: string): boolean {
  const match = TIME_24H_REGEX.exec(timeStr.trim());
  if (!match) return false;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] !== undefined ? Number(match[3]) : 0;
  const now = new Date();
  const inputSeconds = hour * 3600 + minute * 60 + second;
  const nowSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  return inputSeconds < nowSeconds;
}

export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_REGEX.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function isValidTime24h(value: string): boolean {
  const match = TIME_24H_REGEX.exec(value.trim());
  if (!match) return false;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] !== undefined ? Number(match[3]) : 0;
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59 && second >= 0 && second <= 59;
}

export function parsePositiveId(raw: unknown, label: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_ID', `ID ${label} tidak valid`);
  }
  return id;
}

export function parsePagination(query: Record<string, unknown>): {
  page: number;
  limit: number;
  offset: number;
} {
  let page = 1;
  let limit = 50;

  if (query.page !== undefined && String(query.page).trim() !== '') {
    const rawPage = String(query.page).trim();
    if (!/^\d+$/.test(rawPage) || Number(rawPage) < 1) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Parameter halaman atau batas tidak valid', {
        page: 'Parameter page harus bilangan bulat >= 1',
      });
    }
    page = Number(rawPage);
  }

  if (query.limit !== undefined && String(query.limit).trim() !== '') {
    const rawLimit = String(query.limit).trim();
    if (!/^\d+$/.test(rawLimit) || Number(rawLimit) < 1) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Parameter halaman atau batas tidak valid', {
        limit: 'Parameter limit harus bilangan bulat >= 1',
      });
    }
    limit = Math.min(100, Number(rawLimit));
  }

  return { page, limit, offset: (page - 1) * limit };
}
