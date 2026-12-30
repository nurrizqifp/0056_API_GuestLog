import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePositiveId } from '../../utils/validators.js';
import {
  buildAttendanceCsv,
  deleteMempelaiGreeting,
  listMempelaiAttendances,
  listMempelaiEvents,
  listMempelaiGreetings,
} from './mempelai.service.js';

export const mempelaiRouter = Router();

mempelaiRouter.use(requireAuth, requireRole('MEMPELAI'));

// #18 GET /api/mempelai/acara (REQ-EXP-001)
mempelaiRouter.get('/acara', async (req, res, next) => {
  try {
    const rows = await listMempelaiEvents(req.user!.id);
    sendSuccess(res, rows);
  } catch (err) {
    next(err);
  }
});

// #19 GET /api/mempelai/acara/:id/kehadiran(?format=csv) (REQ-EXP-001, 002, 003, D-12)
mempelaiRouter.get('/acara/:id/kehadiran', async (req, res, next) => {
  try {
    const acaraId = parsePositiveId(req.params.id, 'acara');
    const rows = await listMempelaiAttendances(acaraId, req.user!.id);

    if (req.query.format === 'csv') {
      const csv = buildAttendanceCsv(rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="kehadiran-acara-${acaraId}.csv"`,
      );
      res.status(200).send(csv);
      return;
    }

    sendSuccess(res, rows);
  } catch (err) {
    next(err);
  }
});

// #20 GET /api/mempelai/acara/:id/ucapan?q= (REQ-UCP-002, 005)
mempelaiRouter.get('/acara/:id/ucapan', async (req, res, next) => {
  try {
    const acaraId = parsePositiveId(req.params.id, 'acara');
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const rows = await listMempelaiGreetings(acaraId, req.user!.id, q);
    sendSuccess(res, rows);
  } catch (err) {
    next(err);
  }
});

// #21 DELETE /api/mempelai/ucapan/:id (REQ-UCP-004, D-11)
mempelaiRouter.delete('/ucapan/:id', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'ucapan');
    const result = await deleteMempelaiGreeting(id, { id: req.user!.id, role: req.user!.role });
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});
