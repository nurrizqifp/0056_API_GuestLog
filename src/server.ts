import { env, validateRuntimeEnv } from './config/env.js';
import { createApp } from './app.js';
import { closePool } from './db/pool.js';
import { logError, logInfo } from './utils/logger.js';

validateRuntimeEnv();

const app = createApp();
const server = app.listen(env.port, () => {
  logInfo(`GuestLog API berjalan di port ${env.port}`, { nodeEnv: env.nodeEnv });
});

let shuttingDown = false;

function handleShutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) return;
  shuttingDown = true;

  const forceTimer = setTimeout(() => {
    logError('Shutdown timeout, memaksa proses berhenti', { signal });
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  server.close(async (closeErr) => {
    try {
      if (closeErr) {
        logError('Gagal menutup HTTP server', { error: closeErr.message, signal });
      }
      await closePool();
      logInfo('Server dihentikan dengan rapi', { signal });
      clearTimeout(forceTimer);
      process.exit(closeErr ? 1 : 0);
    } catch (err) {
      logError('Gagal menutup koneksi database', {
        error: err instanceof Error ? err.message : String(err),
        signal,
      });
      clearTimeout(forceTimer);
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => handleShutdown('SIGINT'));
process.on('SIGTERM', () => handleShutdown('SIGTERM'));
