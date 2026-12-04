import { fileURLToPath } from 'node:url';
import { closePool, query } from '../db/pool.js';
import { logInfo } from '../utils/logger.js';
import { deleteBuktiFile } from '../utils/upload.js';

export async function cleanupExpiredBukti(): Promise<number> {
  const expired = await query<{ id: number; bukti_path: string }>(
    `SELECT k.id, k.bukti_path
     FROM kehadiran_tamu k
     JOIN acara_pernikahan a ON a.id = k.acara_id
     WHERE k.bukti_path IS NOT NULL
       AND (a.tanggal + INTERVAL '30 days')::date < CURRENT_DATE`,
  );

  for (const row of expired.rows) {
    await deleteBuktiFile(row.bukti_path);
    await query(
      `UPDATE kehadiran_tamu SET bukti_path = NULL, updated_at = now() WHERE id = $1`,
      [row.id],
    );
  }

  logInfo('Cleanup bukti 30 hari selesai', { cleanedCount: expired.rows.length });
  return expired.rows.length;
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  cleanupExpiredBukti()
    .then(async () => {
      await closePool();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Cleanup job failed:', err instanceof Error ? err.message : err);
      await closePool();
      process.exit(1);
    });
}
