import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePositiveId } from '../../utils/validators.js';
import { createPenggunaSchema, updatePenggunaSchema } from './pengguna.schema.js';
import {
  createMempelaiUser,
  deleteMempelaiUser,
  getMempelaiUserById,
  listMempelaiUsers,
  updateMempelaiUser,
} from './pengguna.service.js';

export const penggunaRouter = Router();

penggunaRouter.use(requireAuth, requireRole('PANITIA'));

penggunaRouter.get('/', async (req, res, next) => {
  try {
    const rows = await listMempelaiUsers(req.query as Record<string, unknown>);
    sendSuccess(res, rows);
  } catch (err) {
    next(err);
  }
});

penggunaRouter.post('/', validateBody(createPenggunaSchema), async (req, res, next) => {
  try {
    const created = await createMempelaiUser(req.body);
    sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

penggunaRouter.get('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'pengguna');
    const user = await getMempelaiUserById(id);
    sendSuccess(res, user);
  } catch (err) {
    next(err);
  }
});

penggunaRouter.put('/:id', validateBody(updatePenggunaSchema), async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'pengguna');
    const updated = await updateMempelaiUser(id, req.user!.id, req.body);
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

penggunaRouter.delete('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id, 'pengguna');
    const result = await deleteMempelaiUser(id, { id: req.user!.id, role: req.user!.role });
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});
