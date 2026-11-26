import bcrypt from 'bcryptjs';
import { closePool, query } from '../db/pool.js';
import { env } from '../config/env.js';

async function seedPanitia(): Promise<void> {
  if (!env.databaseUrl) {
    throw new Error('DATABASE_URL is required');
  }

  const nama = (process.env.SEED_PANITIA_NAMA ?? 'Admin Panitia').trim();
  const email = (process.env.SEED_PANITIA_EMAIL ?? '').trim().toLowerCase();
  const password = process.argv[2] ?? process.env.SEED_PANITIA_PASSWORD ?? '';

  if (!email || !password || password.length < 8) {
    throw new Error(
      'SEED_PANITIA_EMAIL and a password (>= 8 chars, via arg or SEED_PANITIA_PASSWORD) are required',
    );
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const existing = await query<{ id: number }>('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rows.length > 0) {
    console.log(`Panitia account already exists for ${email}`);
    return;
  }

  await query(
    `INSERT INTO users (nama, email, password_hash, role, status)
     VALUES ($1, $2, $3, 'PANITIA', 'AKTIF')`,
    [nama, email, passwordHash],
  );
  console.log(`Seeded PANITIA account: ${email}`);
}

seedPanitia()
  .then(async () => {
    await closePool();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('Seed failed:', err instanceof Error ? err.message : err);
    await closePool();
    process.exit(1);
  });
