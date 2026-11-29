import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { query } from '../db/pool.js';

const CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;

export function generateKodeKonfirmasi(): string {
  const bytes = crypto.randomBytes(CODE_LENGTH);
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CHARSET[bytes[i] % CHARSET.length];
  }
  return code;
}

export async function hashKodeKonfirmasi(kode: string): Promise<string> {
  return bcrypt.hash(kode, 10);
}

export interface KehadiranLookupRow {
  id: number;
  acara_id: number;
  kode_konfirmasi_hash: string;
  nama_tamu: string;
  status_hadir: 'HADIR' | 'TIDAK_HADIR';
  jumlah_orang: number;
  status_verifikasi: 'MENUNGGU' | 'TERVERIFIKASI' | 'DITOLAK';
  alasan: string | null;
  bukti_path: string | null;
  ucapan: string | null;
  tanggal_acara: string;
}

export async function findKehadiranByKode(rawKode: string): Promise<KehadiranLookupRow | null> {
  const kode = rawKode.trim().toUpperCase();
  if (kode.length !== CODE_LENGTH) {
    return null;
  }

  const candidates = await query<KehadiranLookupRow>(
    `SELECT k.id,
            k.acara_id,
            k.kode_konfirmasi_hash,
            k.nama_tamu,
            k.status_hadir,
            k.jumlah_orang,
            k.status_verifikasi,
            k.alasan,
            k.bukti_path,
            k.ucapan,
            TO_CHAR(a.tanggal, 'YYYY-MM-DD') AS tanggal_acara
     FROM kehadiran_tamu k
     JOIN acara_pernikahan a ON a.id = k.acara_id
     WHERE k.kode_konfirmasi_hash IS NOT NULL`,
  );

  for (const row of candidates.rows) {
    const match = await bcrypt.compare(kode, row.kode_konfirmasi_hash);
    if (match) {
      return row;
    }
  }

  return null;
}
