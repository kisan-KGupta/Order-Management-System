import { Router } from 'express';
import * as orderController from '../controllers/orderController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { validate } from '../middleware/validate.js';
import {
  cancelOrderSchema,
  createOrderSchema,
  listOrdersQuerySchema,
  orderIdParamsSchema,
  updateOrderStatusSchema,
} from '../validators/orderSchemas.js';

export function createOrderRouter(): Router {
  const router = Router();

  router.use(requireAuth, requireCsrf);

  router.post(
    '/',
    requireRole('CUSTOMER'),
    validate({ body: createOrderSchema }),
    orderController.createOrder,
  );

  router.get(
    '/',
    validate({ query: listOrdersQuerySchema }),
    orderController.listOrders,
  );

  router.get(
    '/:id',
    validate({ params: orderIdParamsSchema }),
    orderController.getOrderById,
  );

  router.patch(
    '/:id/status',
    requireRole('WHOLESALER'),
    validate({ params: orderIdParamsSchema, body: updateOrderStatusSchema }),
    orderController.updateOrderStatus,
  );

  router.post(
    '/:id/cancel',
    validate({ params: orderIdParamsSchema, body: cancelOrderSchema }),
    orderController.cancelOrder,
  );

  return router;
}
