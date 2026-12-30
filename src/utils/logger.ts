const REDACT_KEYS = new Set([
  'password',
  'passwordHash',
  'password_hash',
  'token',
  'accessToken',
  'refreshToken',
  'tokenHash',
  'token_hash',
  'kode',
  'kodeKonfirmasi',
  'kode_konfirmasi',
  'authorization',
  'databaseUrl',
]);

export function sanitizeLogValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(sanitizeLogValue);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = REDACT_KEYS.has(k) ? '[REDACTED]' : sanitizeLogValue(v);
    }
    return out;
  }
  return value;
}

export function logAudit(event: {
  actorId: number | string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: number | string;
  meta?: Record<string, unknown>;
}): void {
  const entry = {
    level: 'audit',
    timestamp: new Date().toISOString(),
    actorId: event.actorId,
    actorRole: event.actorRole,
    action: event.action,
    targetType: event.targetType,
    targetId: event.targetId,
    ...(event.meta ? { meta: sanitizeLogValue(event.meta) } : {}),
  };
  console.log(JSON.stringify(entry));
}

export function logInfo(message: string, meta?: Record<string, unknown>): void {
  console.log(
    JSON.stringify({
      level: 'info',
      timestamp: new Date().toISOString(),
      message,
      ...(meta ? { meta: sanitizeLogValue(meta) } : {}),
    }),
  );
}

export function logError(message: string, meta?: Record<string, unknown>): void {
  console.error(
    JSON.stringify({
      level: 'error',
      timestamp: new Date().toISOString(),
      message,
      ...(meta ? { meta: sanitizeLogValue(meta) } : {}),
    }),
  );
}
