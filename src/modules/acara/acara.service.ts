import { query } from '../../db/pool.js';
import { logAudit } from '../../utils/logger.js';
import { AppError } from '../../utils/response.js';
import {
  getTodayLocalIso,
  isDateBeforeToday,
  isTimeBeforeNow,
  isValidIsoDate,
  parsePagination,
} from '../../utils/validators.js';

const ACARA_JOIN_COLS = `
  a.id,
  a.kategori_id AS "kategoriId",
  k.nama_kategori AS "namaKategori",
  a.mempelai_id AS "mempelaiId",
  u.nama AS "namaAkunMempelai",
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
`;

const ACARA_RETURNING_COLS = `
  id,
  kategori_id AS "kategoriId",
  mempelai_id AS "mempelaiId",
  nama_acara AS "namaAcara",
  nama_mempelai AS "namaMempelai",
  TO_CHAR(tanggal, 'YYYY-MM-DD') AS tanggal,
  waktu::text AS waktu,
  lokasi,
  alamat,
  deskripsi,
  status,
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

async function assertKategoriAndMempelai(kategoriId?: number, mempelaiId?: number): Promise<void> {
  if (kategoriId !== undefined) {
    const kat = await query(
      "SELECT id FROM kategori_acara WHERE id = $1 AND nama_kategori IN ('Akad', 'Resepsi')",
      [kategoriId],
    );
    if (kat.rows.length === 0) {
      throw new AppError(400, 'INVALID_CATEGORY', 'Kategori acara harus Akad atau Resepsi', {
        kategoriId: 'Kategori harus Akad atau Resepsi',
      });
    }
  }
  if (mempelaiId !== undefined) {
    const mem = await query<{ id: number; role: string; status: string }>(
      'SELECT id, role, status FROM users WHERE id = $1',
      [mempelaiId],
    );
    if (mem.rows.length === 0 || mem.rows[0].role !== 'MEMPELAI' || mem.rows[0].status !== 'AKTIF') {
      throw new AppError(400, 'INVALID_MEMPELAI', 'Pemilik acara harus akun Mempelai yang aktif', {
        mempelaiId: 'Akun Mempelai harus berstatus AKTIF',
      });
    }
  }
}

export async function listPanitiaAcara(rawQuery: Record<string, unknown>) {
  const status = typeof rawQuery.status === 'string' ? rawQuery.status.trim() : '';
  const q = typeof rawQuery.q === 'string' ? rawQuery.q.trim() : '';
  const kategoriId = rawQuery.kategoriId ? Number(rawQuery.kategoriId) : undefined;
  const tanggal = typeof rawQuery.tanggal === 'string' ? rawQuery.tanggal.trim() : '';
  const { limit, offset } = parsePagination(rawQuery);

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (status) {
    if (!['AKTIF', 'ARSIP'].includes(status)) {
      throw new AppError(400, 'INVALID_STATUS', 'Filter status acara tidak valid');
    }
    params.push(status);
    conditions.push(`a.status = $${params.length}`);
  }

  if (rawQuery.kategoriId !== undefined && String(rawQuery.kategoriId).trim() !== '') {
    if (kategoriId === undefined || !Number.isInteger(kategoriId) || kategoriId <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Filter kategori tidak valid', {
        kategoriId: 'ID kategori harus bilangan bulat positif',
      });
    }
    params.push(kategoriId);
    conditions.push(`a.kategori_id = $${params.length}`);
  }

  if (tanggal) {
    if (!isValidIsoDate(tanggal)) {
      throw new AppError(400, 'INVALID_DATE', 'Filter tanggal harus format YYYY-MM-DD yang valid', {
        tanggal: 'Format tanggal harus YYYY-MM-DD',
      });
    }
    params.push(tanggal);
    conditions.push(`a.tanggal = $${params.length}::date`);
  }

  if (q) {
    params.push(`%${q}%`);
    conditions.push(
      `(a.nama_acara ILIKE $${params.length} OR a.nama_mempelai ILIKE $${params.length} OR k.nama_kategori ILIKE $${params.length} OR a.tanggal::text ILIKE $${params.length})`,
    );
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(limit, offset);

  const result = await query(
    `SELECT ${ACARA_JOIN_COLS}
     FROM acara_pernikahan a
     JOIN kategori_acara k ON k.id = a.kategori_id
     JOIN users u ON u.id = a.mempelai_id
     ${where}
     ORDER BY a.tanggal ASC, a.waktu ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );

  return result.rows;
}

export async function createAcara(body: {
  kategoriId: number;
  mempelaiId: number;
  namaAcara: string;
  namaMempelai: string;
  tanggal: string;
  waktu: string;
  lokasi: string;
  alamat?: string | null;
  deskripsi?: string | null;
}) {
  if (isDateBeforeToday(body.tanggal)) {
    throw new AppError(400, 'INVALID_DATE', 'Tanggal acara tidak boleh sebelum hari ini', {
      tanggal: 'Tanggal tidak boleh sebelum hari ini',
    });
  }
  if (body.tanggal === getTodayLocalIso() && isTimeBeforeNow(body.waktu)) {
    throw new AppError(400, 'INVALID_TIME', 'Waktu acara untuk hari ini tidak boleh sudah lewat', {
      waktu: 'Waktu acara untuk hari ini tidak boleh sudah lewat',
    });
  }

  await assertKategoriAndMempelai(body.kategoriId, body.mempelaiId);

  const result = await query(
    `INSERT INTO acara_pernikahan
       (kategori_id, mempelai_id, nama_acara, nama_mempelai, tanggal, waktu, lokasi, alamat, deskripsi, status)
     VALUES ($1, $2, $3, $4, $5::date, $6::time, $7, $8, $9, 'AKTIF')
     RETURNING ${ACARA_RETURNING_COLS}`,
    [
      body.kategoriId,
      body.mempelaiId,
      body.namaAcara,
      body.namaMempelai,
      body.tanggal,
      body.waktu,
      body.lokasi,
      body.alamat ?? null,
      body.deskripsi ?? null,
    ],
  );

  return result.rows[0];
}

export async function getAcaraById(id: number) {
  const result = await query(
    `SELECT ${ACARA_JOIN_COLS}
     FROM acara_pernikahan a
     JOIN kategori_acara k ON k.id = a.kategori_id
     JOIN users u ON u.id = a.mempelai_id
     WHERE a.id = $1`,
    [id],
  );

  if (result.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Acara tidak ditemukan');
  }

  return result.rows[0];
}

export async function updateAcara(
  id: number,
  body: {
    kategoriId?: number;
    mempelaiId?: number;
    namaAcara?: string;
    namaMempelai?: string;
    tanggal?: string;
    waktu?: string;
    lokasi?: string;
    alamat?: string | null;
    deskripsi?: string | null;
    status?: string;
  },
) {
  const existing = await query<{
    id: number;
    kategori_id: number;
    mempelai_id: number;
    nama_acara: string;
    nama_mempelai: string;
    tanggal: string;
    waktu: string;
    lokasi: string;
    alamat: string | null;
    deskripsi: string | null;
    status: string;
  }>(
    `SELECT id, kategori_id, mempelai_id, nama_acara, nama_mempelai,
            TO_CHAR(tanggal, 'YYYY-MM-DD') AS tanggal, waktu::text AS waktu,
            lokasi, alamat, deskripsi, status
     FROM acara_pernikahan WHERE id = $1`,
    [id],
  );

  if (existing.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Acara tidak ditemukan');
  }

  const cur = existing.rows[0];
  const nextTanggal = body.tanggal ?? cur.tanggal;
  const nextWaktu = body.waktu ?? cur.waktu;
  if (body.tanggal !== undefined && body.tanggal !== cur.tanggal && isDateBeforeToday(body.tanggal)) {
    throw new AppError(400, 'INVALID_DATE', 'Tanggal acara tidak boleh sebelum hari ini', {
      tanggal: 'Tanggal tidak boleh sebelum hari ini',
    });
  }
  const scheduleChanged =
    nextTanggal !== cur.tanggal || nextWaktu.slice(0, 5) !== cur.waktu.slice(0, 5);
  if (scheduleChanged && nextTanggal === getTodayLocalIso() && isTimeBeforeNow(nextWaktu)) {
    throw new AppError(400, 'INVALID_TIME', 'Waktu acara untuk hari ini tidak boleh sudah lewat', {
      waktu: 'Waktu acara untuk hari ini tidak boleh sudah lewat',
    });
  }

  const nextMempelaiId =
    body.mempelaiId !== undefined && body.mempelaiId !== cur.mempelai_id
      ? body.mempelaiId
      : undefined;
  await assertKategoriAndMempelai(body.kategoriId, nextMempelaiId);

  const result = await query(
    `UPDATE acara_pernikahan
     SET kategori_id = $1,
         mempelai_id = $2,
         nama_acara = $3,
         nama_mempelai = $4,
         tanggal = $5::date,
         waktu = $6::time,
         lokasi = $7,
         alamat = $8,
         deskripsi = $9,
         status = $10,
         updated_at = now()
     WHERE id = $11
     RETURNING ${ACARA_RETURNING_COLS}`,
    [
      body.kategoriId ?? cur.kategori_id,
      body.mempelaiId ?? cur.mempelai_id,
      body.namaAcara ?? cur.nama_acara,
      body.namaMempelai ?? cur.nama_mempelai,
      nextTanggal,
      nextWaktu,
      body.lokasi ?? cur.lokasi,
      body.alamat !== undefined ? body.alamat : cur.alamat,
      body.deskripsi !== undefined ? body.deskripsi : cur.deskripsi,
      body.status ?? cur.status,
      id,
    ],
  );

  return result.rows[0];
}

export async function deleteOrArchiveAcara(id: number, actor: { id: number; role: string }) {
  const existing = await query('SELECT id FROM acara_pernikahan WHERE id = $1', [id]);
  if (existing.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Acara tidak ditemukan');
  }

  const hasAttendance = await query('SELECT id FROM kehadiran_tamu WHERE acara_id = $1 LIMIT 1', [
    id,
  ]);

  if (hasAttendance.rows.length > 0) {
    await query(`UPDATE acara_pernikahan SET status = 'ARSIP', updated_at = now() WHERE id = $1`, [
      id,
    ]);
    logAudit({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ARCHIVE_EVENT',
      targetType: 'acara_pernikahan',
      targetId: id,
    });
    return { id, action: 'ARCHIVED', status: 'ARSIP' };
  }

  await query('DELETE FROM acara_pernikahan WHERE id = $1', [id]);
  logAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'DELETE_EVENT',
    targetType: 'acara_pernikahan',
    targetId: id,
  });
  return { id, action: 'DELETED' };
}
