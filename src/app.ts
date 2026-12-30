import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { query } from './db/pool.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { acaraRouter } from './modules/acara/acara.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { kategoriRouter } from './modules/kategori/kategori.routes.js';
import { publicRouter } from './modules/kehadiran/public.routes.js';
import { panitiaKehadiranRouter } from './modules/kehadiran/verifikasi.routes.js';
import { mempelaiRouter } from './modules/mempelai/mempelai.routes.js';
import { penggunaRouter } from './modules/pengguna/pengguna.routes.js';
import { publicUcapanRouter } from './modules/ucapan/ucapan.public.routes.js';

export function createApp() {
  const app = express();

  if (env.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));
  app.use(requestLogger);

  app.get('/health', (_req, res) => {
    res.json({ data: { status: 'ok' } });
  });

  app.get('/health/db', async (_req, res) => {
    const startedAt = Date.now();
    try {
      const result = await query<{ server_time: string; database: string }>(
        'SELECT NOW() AS server_time, current_database() AS database',
      );
      res.json({
        data: {
          status: 'ok',
          database: result.rows[0]?.database ?? null,
          serverTime: result.rows[0]?.server_time ?? null,
          latencyMs: Date.now() - startedAt,
        },
      });
    } catch {
      res.status(503).json({
        error: {
          code: 'DB_UNAVAILABLE',
          message: 'Koneksi database gagal',
        },
      });
    }
  });

  // F1 Auth
  app.use('/api/auth', authRouter);

  // F5 & F7 Public (Tamu tanpa login / kode konfirmasi)
  app.use('/api/public', publicRouter);
  app.use('/api/public', publicUcapanRouter);

  // F2, F3, F4, F6 Panitia
  app.use('/api/panitia/acara', acaraRouter);
  app.use('/api/panitia/kategori', kategoriRouter);
  app.use('/api/panitia/pengguna', penggunaRouter);
  app.use('/api/panitia', panitiaKehadiranRouter);

  // F7 & F8 Mempelai
  app.use('/api/mempelai', mempelaiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
