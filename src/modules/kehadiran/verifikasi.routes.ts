import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePositiveId } from '../../utils/validators.js';
import { manualKehadiranSchema, verifyKehadiranSchema } from './kehadiran.schema.js';
import {
  createManualAttendance,
  deleteAttendance,
  getAttendanceDetail,
  getAttendanceProofPath,
  listEventAttendances,
  verifyAttendance,
} from './verifikasi.service.js';

export const panitiaKehadiranRouter = Router();

panitiaKehadiranRouter.use(requireAuth, requireRole('PANITIA'));

// #15 GET /api/panitia/acara/:id/kehadiran
panitiaKehadiranRouter.get('/acara/:id/kehadiran', async (req, res, next) => {
  try {
    const acaraId = parsePositiveId(req.params.id, 'acara');
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const rows = await listEventAttendances(acaraId, status, q);
    sendSuccess(res, rows);
  } catch (err) {
    next(err);
  }
});

// #15 POST /api/panitia/acara/:id/kehadiran — input manual Panitia (REQ-VER-001)
panitiaKehadiranRouter.post(
  '/acara/:id/kehadiran',
  validateBody(manualKehadiranSchema),
  async (req, res, next) => {
    try {
      const acaraId = parsePositiveId(req.params.id, 'acara');
      const created = await createManualAttendance(acaraId, req.user!.id, req.body);
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  },
);

// #16 GET /api/panitia/kehadiran/:id
panitiaKehadiranRouter.get('/kehadiran/:id', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'kehadiran');
    const detail = await getAttendanceDetail(id);
    sendSuccess(res, detail);
  } catch (err) {
    next(err);
  }
});

// #17 GET /api/panitia/kehadiran/:id/bukti
panitiaKehadiranRouter.get('/kehadiran/:id/bukti', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'kehadiran');
    const absolutePath = await getAttendanceProofPath(id);
    res.sendFile(absolutePath);
  } catch (err) {
    next(err);
  }
});

// #16 PUT /api/panitia/kehadiran/:id — verifikasi / tolak (REQ-VER-003, 006, 007)
panitiaKehadiranRouter.put(
  '/kehadiran/:id',
  validateBody(verifyKehadiranSchema),
  async (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'kehadiran');
      const updated = await verifyAttendance(id, req.user!.id, req.body);
      sendSuccess(res, updated);
    } catch (err) {
      next(err);
    }
  },
);

// #16 DELETE /api/panitia/kehadiran/:id — hapus kehadiran + berkas bukti (REQ-VER-004)
panitiaKehadiranRouter.delete('/kehadiran/:id', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'kehadiran');
    const result = await deleteAttendance(id, { id: req.user!.id, role: req.user!.role });
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});
