import { Router } from 'express';
import * as adminUserController from '../controllers/adminUserController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { validate } from '../middleware/validate.js';
import {
  createWholesalerSchema,
  listAuditLogsQuerySchema,
  listUsersQuerySchema,
  updateUserStatusSchema,
  userIdParamsSchema,
} from '../validators/adminUserSchemas.js';

export function createAdminRouter(): Router {
  const router = Router();

  router.use(requireAuth, requireRole('ADMIN'), requireCsrf);

  router.post(
    '/wholesalers',
    validate({ body: createWholesalerSchema }),
    adminUserController.createWholesaler,
  );

  router.get(
    '/users',
    validate({ query: listUsersQuerySchema }),
    adminUserController.listUsers,
  );

  router.patch(
    '/users/:id/status',
    validate({ params: userIdParamsSchema, body: updateUserStatusSchema }),
    adminUserController.updateUserStatus,
  );

  router.get(
    '/audit-logs',
    validate({ query: listAuditLogsQuerySchema }),
    adminUserController.listAuditLogs,
  );

  return router;
}
