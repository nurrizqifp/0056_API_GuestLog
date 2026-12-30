import { query } from '../../db/pool.js';
import { logAudit } from '../../utils/logger.js';
import { AppError } from '../../utils/response.js';

export interface MempelaiAttendanceRow {
  namaTamu: string;
  jumlahOrang: number;
  statusHadir: string;
  statusVerifikasi: string;
  verifiedAt: Date | string | null;
}

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // D-12: cegah CSV injection
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildAttendanceCsv(rows: MempelaiAttendanceRow[]): string {
  const header = 'nama_tamu,jumlah_orang,status_hadir,status_verifikasi,verified_at';
  const lines = rows.map((r) =>
    [
      sanitizeCsvCell(r.namaTamu),
      sanitizeCsvCell(r.jumlahOrang),
      sanitizeCsvCell(r.statusHadir),
      sanitizeCsvCell(r.statusVerifikasi),
      sanitizeCsvCell(r.verifiedAt ? new Date(r.verifiedAt).toISOString() : ''),
    ].join(','),
  );
  return [header, ...lines].join('\r\n');
}

async function assertEventOwnership(acaraId: number, mempelaiId: number): Promise<void> {
  const res = await query<{ id: number; mempelai_id: number }>(
    'SELECT id, mempelai_id FROM acara_pernikahan WHERE id = $1',
    [acaraId],
  );
  if (res.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Acara tidak ditemukan');
  }
  if (res.rows[0].mempelai_id !== mempelaiId) {
    throw new AppError(403, 'FORBIDDEN', 'Anda tidak memiliki akses ke acara ini');
  }
}

export async function listMempelaiEvents(mempelaiId: number) {
  const result = await query(
    `SELECT a.id,
            a.kategori_id AS "kategoriId",
            k.nama_kategori AS "namaKategori",
            a.nama_acara AS "namaAcara",
            a.nama_mempelai AS "namaMempelai",
            TO_CHAR(a.tanggal, 'YYYY-MM-DD') AS tanggal,
            a.waktu::text AS waktu,
            a.lokasi,
            a.alamat,
            a.deskripsi,
            a.status,
            a.created_at AS "createdAt",
            a.updated_at AS "updatedAt"
     FROM acara_pernikahan a
     JOIN kategori_acara k ON k.id = a.kategori_id
     WHERE a.mempelai_id = $1
     ORDER BY a.tanggal ASC, a.waktu ASC`,
    [mempelaiId],
  );

  return result.rows;
}

export async function listMempelaiAttendances(
  acaraId: number,
  mempelaiId: number,
): Promise<MempelaiAttendanceRow[]> {
  await assertEventOwnership(acaraId, mempelaiId);

  const rowsRes = await query<MempelaiAttendanceRow>(
    `SELECT nama_tamu AS "namaTamu",
            jumlah_orang AS "jumlahOrang",
            status_hadir AS "statusHadir",
            status_verifikasi AS "statusVerifikasi",
            verified_at AS "verifiedAt"
     FROM kehadiran_tamu
     WHERE acara_id = $1
     ORDER BY created_at ASC`,
    [acaraId],
  );

  return rowsRes.rows;
}

export async function listMempelaiGreetings(acaraId: number, mempelaiId: number, q: string) {
  await assertEventOwnership(acaraId, mempelaiId);

  const params: unknown[] = [acaraId];
  let qFilter = '';
  if (q) {
    params.push(`%${q}%`);
    qFilter = `AND nama_tamu ILIKE $2`;
  }

  const result = await query(
    `SELECT id,
            nama_tamu AS "namaTamu",
            ucapan,
            updated_at AS "updatedAt"
     FROM kehadiran_tamu
     WHERE acara_id = $1 AND ucapan IS NOT NULL ${qFilter}
     ORDER BY updated_at DESC`,
    params,
  );

  return result.rows;
}

export async function deleteMempelaiGreeting(id: number, actor: { id: number; role: string }) {
  const existing = await query<{ id: number; mempelai_id: number; ucapan: string | null }>(
    `SELECT k.id, a.mempelai_id, k.ucapan
     FROM kehadiran_tamu k
     JOIN acara_pernikahan a ON a.id = k.acara_id
     WHERE k.id = $1`,
    [id],
  );

  if (existing.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Data ucapan tidak ditemukan');
  }

  if (existing.rows[0].mempelai_id !== actor.id) {
    throw new AppError(403, 'FORBIDDEN', 'Anda tidak berhak menghapus ucapan pada acara ini');
  }

  await query(`UPDATE kehadiran_tamu SET ucapan = NULL, updated_at = now() WHERE id = $1`, [id]);

  logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'DELETE_GREETING',
    targetType: 'kehadiran_tamu',
    targetId: id,
  });

  return { id, deleted: true };
}
