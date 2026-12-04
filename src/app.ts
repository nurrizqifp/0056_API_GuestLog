import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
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

  app.get('/health', (_req, res) => {
    res.json({ data: { status: 'ok' } });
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
