import { Router } from 'express';
import * as productController from '../controllers/productController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { createUploadRateLimiter, handleProductImageUpload } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import {
  adjustStockSchema,
  createProductSchema,
  listProductsQuerySchema,
  listStockMovementsQuerySchema,
  mediaKeyParamsSchema,
  productIdParamsSchema,
  productImageParamsSchema,
  updateProductSchema,
} from '../validators/productSchemas.js';

export function createProductRouter(): Router {
  const router = Router();
  const uploadRateLimiter = createUploadRateLimiter();

  router.use(requireAuth, requireCsrf);

  router.get('/', validate({ query: listProductsQuerySchema }), productController.listProducts);

  router.get('/filters', productController.catalogueFilters);
  router.get(
    '/media/:storageKey',
    validate({ params: mediaKeyParamsSchema }),
    productController.getProductMedia,
  );
  router.get(
    '/archived',
    requireRole('WHOLESALER'),
    validate({ query: listStockMovementsQuerySchema }),
    productController.archived,
  );
  router.post(
    '/:id/activate',
    requireRole('WHOLESALER'),
    validate({ params: productIdParamsSchema }),
    productController.activate,
  );
  router.get('/:id', validate({ params: productIdParamsSchema }), productController.getProductById);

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

  router.get(
    '/:id/images',
    validate({ params: productIdParamsSchema }),
    productController.listProductImages,
  );

  router.post(
    '/:id/images',
    requireRole('WHOLESALER'),
    uploadRateLimiter,
    validate({ params: productIdParamsSchema }),
    handleProductImageUpload,
    productController.uploadProductImages,
  );

  router.patch(
    '/:id/images/:imageId/cover',
    requireRole('WHOLESALER'),
    validate({ params: productImageParamsSchema }),
    productController.setCoverProductImage,
  );

  router.delete(
    '/:id/images/:imageId',
    requireRole('WHOLESALER'),
    validate({ params: productImageParamsSchema }),
    productController.deleteProductImage,
  );

  return router;
}
