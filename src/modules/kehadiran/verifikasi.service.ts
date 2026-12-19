import bcrypt from 'bcryptjs';
import fs from 'node:fs/promises';
import { query } from '../../db/pool.js';
import { logAudit } from '../../utils/logger.js';
import { AppError } from '../../utils/response.js';
import { deleteBuktiFile, resolveBuktiPath } from '../../utils/upload.js';

// G-04: Semua query Panitia memilih kolom eksplisit TANPA ucapan
const PANITIA_KEHADIRAN_COLS = `
  id,
  acara_id AS "acaraId",
  verified_by AS "verifiedBy",
  nama_tamu AS "namaTamu",
  status_hadir AS "statusHadir",
  jumlah_orang AS "jumlahOrang",
  status_verifikasi AS "statusVerifikasi",
  alasan,
  (bukti_path IS NOT NULL) AS "hasBukti",
  verified_at AS "verifiedAt",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

export async function listEventAttendances(acaraId: number, status: string, q: string) {
  const acara = await query('SELECT id FROM acara_pernikahan WHERE id = $1', [acaraId]);
  if (acara.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Acara tidak ditemukan');
  }

  const conditions: string[] = ['acara_id = $1'];
  const params: unknown[] = [acaraId];

  if (status) {
    if (!['MENUNGGU', 'TERVERIFIKASI', 'DITOLAK'].includes(status)) {
      throw new AppError(400, 'INVALID_STATUS', 'Filter status verifikasi tidak valid');
    }
    params.push(status);
    conditions.push(`status_verifikasi = $${params.length}`);
  }

  // Jika q bukan kode konfirmasi 8 karakter, filter langsung di SQL
  const looksLikeKode = /^[A-Za-z0-9]{8}$/.test(q);
  if (q && !looksLikeKode) {
    params.push(`%${q}%`);
    conditions.push(`nama_tamu ILIKE $${params.length}`);
  }

  const result = await query<{
    id: number;
    kode_konfirmasi_hash?: string | null;
    namaTamu: string;
  }>(
    `SELECT ${PANITIA_KEHADIRAN_COLS}
     FROM kehadiran_tamu
     WHERE ${conditions.join(' AND ')}
     ORDER BY created_at DESC`,
    params,
  );

  if (q && looksLikeKode) {
    const hashRes = await query<{ id: number; kode_konfirmasi_hash: string | null }>(
      `SELECT id, kode_konfirmasi_hash
       FROM kehadiran_tamu
       WHERE ${conditions.join(' AND ')}`,
      params,
    );
    const matchedIds = new Set<number>();
    const upperQ = q.toUpperCase();
    for (const r of hashRes.rows) {
      if (r.kode_konfirmasi_hash && (await bcrypt.compare(upperQ, r.kode_konfirmasi_hash))) {
        matchedIds.add(r.id);
      }
    }
    return result.rows.filter(
      (r) => matchedIds.has(r.id) || r.namaTamu.toLowerCase().includes(q.toLowerCase()),
    );
  }

  return result.rows;
}

export async function createManualAttendance(
  acaraId: number,
  actorId: number,
  body: { namaTamu: string; statusHadir: string; jumlahOrang: number; alasan: string },
) {
  const acara = await query<{ id: number; status: string }>(
    'SELECT id, status FROM acara_pernikahan WHERE id = $1',
    [acaraId],
  );
  if (acara.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Acara tidak ditemukan');
  }
  if (acara.rows[0].status !== 'AKTIF') {
    throw new AppError(
      409,
      'EVENT_ARCHIVED',
      'Acara sudah diarsipkan dan tidak menerima input kehadiran baru',
    );
  }

  const result = await query(
    `INSERT INTO kehadiran_tamu
       (acara_id, verified_by, kode_konfirmasi_hash, nama_tamu, status_hadir, jumlah_orang, status_verifikasi, alasan, verified_at)
     VALUES ($1, $2, NULL, $3, $4, $5, 'TERVERIFIKASI', $6, now())
     RETURNING ${PANITIA_KEHADIRAN_COLS}`,
    [acaraId, actorId, body.namaTamu, body.statusHadir, body.jumlahOrang, body.alasan],
  );

  return result.rows[0];
}

export async function getAttendanceDetail(id: number) {
  const result = await query(
    `SELECT ${PANITIA_KEHADIRAN_COLS}
     FROM kehadiran_tamu
     WHERE id = $1`,
    [id],
  );

  if (result.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Data kehadiran tidak ditemukan');
  }

  return result.rows[0];
}

export async function getAttendanceProofPath(id: number): Promise<string> {
  const result = await query<{ bukti_path: string | null }>(
    'SELECT bukti_path FROM kehadiran_tamu WHERE id = $1',
    [id],
  );

  if (result.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Data kehadiran tidak ditemukan');
  }

  const buktiPath = result.rows[0].bukti_path;
  if (!buktiPath) {
    throw new AppError(404, 'FILE_NOT_FOUND', 'Bukti undangan tidak tersedia');
  }

  const absolutePath = resolveBuktiPath(buktiPath);
  try {
    await fs.access(absolutePath);
  } catch {
    throw new AppError(404, 'FILE_NOT_FOUND', 'Berkas bukti tidak ditemukan di penyimpanan');
  }

  return absolutePath;
}

export async function verifyAttendance(
  id: number,
  actorId: number,
  body: { statusVerifikasi: 'TERVERIFIKASI' | 'DITOLAK'; alasan?: string | null },
) {
  const existing = await query<{ id: number; status_verifikasi: string }>(
    'SELECT id, status_verifikasi FROM kehadiran_tamu WHERE id = $1',
    [id],
  );
  if (existing.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Data kehadiran tidak ditemukan');
  }

  if (existing.rows[0].status_verifikasi !== 'MENUNGGU') {
    throw new AppError(
      409,
      'STATUS_ALREADY_FINAL',
      'Status verifikasi sudah final dan tidak dapat diubah langsung',
    );
  }

  const result = await query(
    `UPDATE kehadiran_tamu
     SET status_verifikasi = $1,
         alasan = $2,
         verified_by = $3,
         verified_at = now(),
         updated_at = now()
     WHERE id = $4
     RETURNING ${PANITIA_KEHADIRAN_COLS}`,
    [body.statusVerifikasi, body.statusVerifikasi === 'DITOLAK' ? body.alasan : null, actorId, id],
  );

  return result.rows[0];
}

export async function deleteAttendance(id: number, actor: { id: number; role: string }) {
  const existing = await query<{ id: number; bukti_path: string | null }>(
    'SELECT id, bukti_path FROM kehadiran_tamu WHERE id = $1',
    [id],
  );
  if (existing.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Data kehadiran tidak ditemukan');
  }

  await query('DELETE FROM kehadiran_tamu WHERE id = $1', [id]);
  await deleteBuktiFile(existing.rows[0].bukti_path);

  logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'DELETE_ATTENDANCE',
    targetType: 'kehadiran_tamu',
    targetId: id,
  });

  return { id, deleted: true };
}
