import fs from 'node:fs';
import { Pool, QueryResult, QueryResultRow } from 'pg';
import { env } from '../config/env.js';

let pool: Pool | null = null;

function normalizeConnectionString(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('ssl');
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function getPool(): Pool {
  if (!pool) {
    const sslConfig = env.dbSsl
      ? {
          rejectUnauthorized: env.dbSslRejectUnauthorized,
          ...(env.dbSslCaPath
            ? { ca: fs.readFileSync(env.dbSslCaPath, 'utf-8') }
            : {}),
        }
      : false;
    pool = new Pool({
      connectionString: normalizeConnectionString(env.databaseUrl),
      ssl: sslConfig,
      max: 10,
      connectionTimeoutMillis: 15_000,
    });
  }
  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
