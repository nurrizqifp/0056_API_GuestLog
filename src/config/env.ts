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

export function validateRuntimeEnv(config: typeof env = env): void {
  const missing: string[] = [];
  if (!config.databaseUrl) missing.push('DATABASE_URL');
  if (!config.jwtAccessSecret) missing.push('JWT_ACCESS_SECRET');
  if (!config.jwtRefreshSecret) missing.push('JWT_REFRESH_SECRET');

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  if (!/^postgres(?:ql)?:\/\//i.test(config.databaseUrl)) {
    throw new Error('DATABASE_URL must use postgres:// or postgresql:// scheme');
  }

  const minSecretLen = config.nodeEnv === 'production' ? 32 : 16;
  if (
    config.jwtAccessSecret.length < minSecretLen ||
    config.jwtRefreshSecret.length < minSecretLen
  ) {
    throw new Error(`JWT secrets must be at least ${minSecretLen} characters long`);
  }

  if (config.jwtAccessSecret === config.jwtRefreshSecret) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different');
  }
}
