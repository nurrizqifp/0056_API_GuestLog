import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import { env } from '../config/env.js';
import { AppError } from './response.js';

const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB (G-14)
const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
};

export const uploadBuktiMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
});

export async function validateAndSaveBukti(file: Express.Multer.File | undefined): Promise<string> {
  if (!file) {
    throw new AppError(400, 'FILE_REQUIRED', 'Bukti undangan wajib diunggah', {
      bukti: 'Berkas bukti wajib diunggah',
    });
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new AppError(400, 'FILE_TOO_LARGE', 'Ukuran berkas maksimal 2 MB', {
      bukti: 'Ukuran berkas maksimal 2 MB',
    });
  }

  // G-14 / T-19: periksa tipe file dari magic bytes (isi file), bukan ekstensi
  const detected = await fileTypeFromBuffer(file.buffer);
  if (!detected || !ALLOWED_MIME_TO_EXT[detected.mime]) {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      'Tipe berkas tidak valid. Hanya JPG, PNG, atau PDF yang diizinkan.',
      { bukti: 'Format berkas harus JPG, PNG, atau PDF' },
    );
  }

  await fs.mkdir(env.uploadDir, { recursive: true });
  const ext = ALLOWED_MIME_TO_EXT[detected.mime];
  const filename = `${crypto.randomUUID()}${ext}`;
  const targetPath = path.join(env.uploadDir, filename);

  await fs.writeFile(targetPath, file.buffer);
  return filename;
}

export async function deleteBuktiFile(filename: string | null | undefined): Promise<void> {
  if (!filename) return;
  const safeName = path.basename(filename);
  const fullPath = path.join(env.uploadDir, safeName);
  try {
    await fs.unlink(fullPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw err;
    }
  }
}

export function resolveBuktiPath(filename: string): string {
  return path.join(env.uploadDir, path.basename(filename));
}
