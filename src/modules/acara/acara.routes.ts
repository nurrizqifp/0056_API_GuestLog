import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePositiveId } from '../../utils/validators.js';
import { createAcaraSchema, updateAcaraSchema } from './acara.schema.js';
import {
  createAcara,
  deleteOrArchiveAcara,
  getAcaraById,
  listPanitiaAcara,
  updateAcara,
} from './acara.service.js';

export const acaraRouter = Router();

acaraRouter.use(requireAuth, requireRole('PANITIA'));

acaraRouter.get('/', async (req, res, next) => {
  try {
    const rows = await listPanitiaAcara(req.query as Record<string, unknown>);
    sendSuccess(res, rows);
  } catch (err) {
    next(err);
  }
});

acaraRouter.post('/', validateBody(createAcaraSchema), async (req, res, next) => {
  try {
    const created = await createAcara(req.body);
    sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

acaraRouter.get('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'acara');
    const detail = await getAcaraById(id);
    sendSuccess(res, detail);
  } catch (err) {
    next(err);
  }
});

acaraRouter.put('/:id', validateBody(updateAcaraSchema), async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'acara');
    const updated = await updateAcara(id, req.body);
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

acaraRouter.delete('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'acara');
    const result = await deleteOrArchiveAcara(id, { id: req.user!.id, role: req.user!.role });
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});
