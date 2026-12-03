import { Router } from 'express';
import * as productController from '../controllers/productController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { validate } from '../middleware/validate.js';
import {
  adjustStockSchema,
  createProductSchema,
  listProductsQuerySchema,
  listStockMovementsQuerySchema,
  productIdParamsSchema,
  updateProductSchema,
} from '../validators/productSchemas.js';

export function createProductRouter(): Router {
  const router = Router();

  router.use(requireAuth, requireCsrf);

  router.get(
    '/',
    validate({ query: listProductsQuerySchema }),
    productController.listProducts,
  );

  router.get(
    '/:id',
    validate({ params: productIdParamsSchema }),
    productController.getProductById,
  );

  router.post(
    '/',
    requireRole('WHOLESALER'),
    validate({ body: createProductSchema }),
    productController.createProduct,
  );

  router.patch(
    '/:id',
    requireRole('WHOLESALER'),
    validate({ params: productIdParamsSchema, body: updateProductSchema }),
    productController.updateProduct,
  );

  router.delete(
    '/:id',
    requireRole('WHOLESALER'),
    validate({ params: productIdParamsSchema }),
    productController.deactivateProduct,
  );

  router.post(
    '/:id/stock-adjustments',
    requireRole('WHOLESALER'),
    validate({ params: productIdParamsSchema, body: adjustStockSchema }),
    productController.adjustStock,
  );

  router.get(
    '/:id/stock-movements',
    requireRole('WHOLESALER', 'ADMIN'),
    validate({ params: productIdParamsSchema, query: listStockMovementsQuerySchema }),
    productController.listStockMovements,
  );

  return router;
}
