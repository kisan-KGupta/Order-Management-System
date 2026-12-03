import { Router } from 'express';
import * as orderController from '../controllers/orderController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export function createWholesalerRouter(): Router {
  const router = Router();

  router.use(requireAuth, requireRole('WHOLESALER'));
  router.get('/customers', orderController.listWholesalerCustomers);

  return router;
}
