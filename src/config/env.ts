import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config();

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value.toLowerCase() === 'true';
}

export const env = {
  port: Number(process.env.PORT ?? 3000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  trustProxy: parseBoolean(process.env.TRUST_PROXY, false),
  databaseUrl: process.env.DATABASE_URL ?? '',
  dbSsl: parseBoolean(process.env.DB_SSL, true),
  dbSslRejectUnauthorized: parseBoolean(process.env.DB_SSL_REJECT_UNAUTHORIZED, true),
  dbSslCaPath: process.env.DB_SSL_CA_PATH
    ? path.resolve(process.cwd(), process.env.DB_SSL_CA_PATH)
    : undefined,
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET ?? '',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET ?? '',
  uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR ?? './storage/bukti'),
};

export function validateRuntimeEnv(): void {
  const missing: string[] = [];
  if (!env.databaseUrl) missing.push('DATABASE_URL');
  if (!env.jwtAccessSecret) missing.push('JWT_ACCESS_SECRET');
  if (!env.jwtRefreshSecret) missing.push('JWT_REFRESH_SECRET');

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}
