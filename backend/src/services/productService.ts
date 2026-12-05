import { pool } from '../config/database.js';
import * as auditLogRepository from '../repositories/auditLogRepository.js';
import * as productRepository from '../repositories/productRepository.js';
import * as stockMovementRepository from '../repositories/stockMovementRepository.js';
import type { PublicUser } from '../types/auth.js';
import type { Product, ProductImageRecord, StockMovement } from '../types/product.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.js';
import {
  deleteStoredImage,
  MAX_IMAGES_PER_PRODUCT,
  processAndStoreImage,
  resolveStoragePath,
} from '../utils/imageStorage.js';
import type {
  AdjustStockInput,
  CreateProductInput,
  ListProductsQuery,
  ListStockMovementsQuery,
  UpdateProductInput,
} from '../validators/productSchemas.js';

export async function createProduct(
  wholesalerId: string,
  input: CreateProductInput,
): Promise<Product> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const product = await productRepository.createProduct(
      {
        wholesalerId,
        sku: input.sku,
        name: input.name,
        description: input.description,
        price: input.price,
        stockQuantity: input.initialStock,
        category: input.category,
      },
      client,
    );

    if (input.initialStock > 0) {
      await stockMovementRepository.createStockMovement(
        {
          productId: product.id,
          actorUserId: wholesalerId,
          movementType: 'INITIAL',
          quantityDelta: input.initialStock,
          balanceAfter: input.initialStock,
          reason: 'Initial product stock',
        },
        client,
      );
    }

    await auditLogRepository.createAuditLog(
      {
        actorUserId: wholesalerId,
        action: 'PRODUCT_CREATED',
        entityType: 'product',
        entityId: product.id,
        metadata: {
          sku: product.sku,
          price: product.price,
          initialStock: input.initialStock,
        },
      },
      client,
    );

    await client.query('COMMIT');
    return product;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function listProducts(query: ListProductsQuery): Promise<{
  items: Product[];
  page: number;
  limit: number;
  total: number;
}> {
  const { items, total } = await productRepository.listActiveProducts(query);
  return {
    items,
    page: query.page,
    limit: query.limit,
    total,
  };
}

export async function getProductById(productId: string): Promise<Product> {
  const product = await productRepository.findActiveProductById(productId);
  if (!product) {
    throw new NotFoundError('Product not found');
  }
  const images = await productRepository.listProductImages(product.id);
  return { ...product, images };
}

export async function updateProduct(
  wholesalerId: string,
  productId: string,
  input: UpdateProductInput,
): Promise<Product> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const updated = await productRepository.updateOwnedProduct(
      productId,
      wholesalerId,
      input,
      client,
    );

    if (!updated) {
      const state = await productRepository.findProductOwnershipState(productId, client);
      if (!state || state.isDeleted) {
        throw new NotFoundError('Product not found');
      }
      throw new ForbiddenError('You do not have permission to modify this product');
    }

    await auditLogRepository.createAuditLog(
      {
        actorUserId: wholesalerId,
        action: 'PRODUCT_UPDATED',
        entityType: 'product',
        entityId: updated.id,
        metadata: { ...input },
      },
      client,
    );

    await client.query('COMMIT');
    return updated;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function deactivateProduct(wholesalerId: string, productId: string): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const deleted = await productRepository.softDeleteOwnedProduct(productId, wholesalerId, client);

    if (!deleted) {
      const state = await productRepository.findProductOwnershipState(productId, client);
      if (!state || state.isDeleted) {
        throw new NotFoundError('Product not found');
      }
      throw new ForbiddenError('You do not have permission to deactivate this product');
    }

    await auditLogRepository.createAuditLog(
      {
        actorUserId: wholesalerId,
        action: 'PRODUCT_DEACTIVATED',
        entityType: 'product',
        entityId: productId,
        metadata: {},
      },
      client,
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function adjustStock(
  wholesalerId: string,
  productId: string,
  input: AdjustStockInput,
): Promise<{ product: Product; movement: StockMovement }> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const lockedProduct = await productRepository.findProductForUpdate(productId, client);
    if (!lockedProduct || lockedProduct.isDeleted) {
      throw new NotFoundError('Product not found');
    }

    if (lockedProduct.wholesalerId !== wholesalerId) {
      throw new ForbiddenError('You do not have permission to adjust stock for this product');
    }

    const newStock = lockedProduct.stockQuantity + input.quantityDelta;
    if (newStock < 0) {
      throw new ConflictError('Insufficient stock for requested adjustment');
    }

    const updatedProduct = await productRepository.updateOwnedProductStock(
      productId,
      wholesalerId,
      newStock,
      client,
    );
    if (!updatedProduct) {
      throw new NotFoundError('Product not found');
    }

    const movement = await stockMovementRepository.createStockMovement(
      {
        productId,
        actorUserId: wholesalerId,
        movementType: 'ADJUSTMENT',
        quantityDelta: input.quantityDelta,
        balanceAfter: newStock,
        reason: input.reason,
      },
      client,
    );

    await auditLogRepository.createAuditLog(
      {
        actorUserId: wholesalerId,
        action: 'STOCK_ADJUSTED',
        entityType: 'product',
        entityId: productId,
        metadata: {
          quantityDelta: input.quantityDelta,
          balanceAfter: newStock,
          reason: input.reason,
        },
      },
      client,
    );

    await client.query('COMMIT');
    return { product: updatedProduct, movement };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function listStockMovements(
  actor: PublicUser,
  productId: string,
  query: ListStockMovementsQuery,
): Promise<{ items: StockMovement[]; page: number; limit: number; total: number }> {
  const product = await productRepository.findActiveProductById(productId);
  if (!product) {
    throw new NotFoundError('Product not found');
  }

  if (actor.role === 'WHOLESALER' && product.wholesalerId !== actor.id) {
    throw new ForbiddenError('You do not have permission to view stock movements for this product');
  }

  const { items, total } = await stockMovementRepository.listStockMovementsByProduct({
    productId,
    page: query.page,
    limit: query.limit,
  });

  return {
    items,
    page: query.page,
    limit: query.limit,
    total,
  };
}

export async function archivedProducts(wholesalerId: string, page: number, limit: number) {
  return productRepository.listActiveProducts({ wholesalerId, page, limit, archived: true });
}
export async function activateProduct(wholesalerId: string, productId: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      'UPDATE products SET deleted_at=NULL, updated_at=now() WHERE id=$1 AND wholesaler_id=$2 AND deleted_at IS NOT NULL',
      [productId, wholesalerId],
    );
    if (!result.rowCount) throw new NotFoundError('Archived product not found');
    await auditLogRepository.createAuditLog(
      {
        actorUserId: wholesalerId,
        entityId: productId,
        entityType: 'product',
        action: 'PRODUCT_ACTIVATED',
      },
      client,
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function listProductImages(productId: string): Promise<ProductImageRecord[]> {
  const product = await productRepository.findActiveProductById(productId);
  if (!product) {
    throw new NotFoundError('Product not found');
  }
  return productRepository.listProductImages(productId);
}

export async function uploadProductImages(
  wholesalerId: string,
  productId: string,
  files: Express.Multer.File[],
): Promise<ProductImageRecord[]> {
  if (!files || files.length === 0) {
    throw new BadRequestError('Select at least one image to upload');
  }

  const state = await productRepository.findProductOwnershipState(productId);
  if (!state || state.isDeleted) {
    throw new NotFoundError('Product not found');
  }
  if (state.wholesalerId !== wholesalerId) {
    throw new ForbiddenError('You do not have permission to manage images for this product');
  }

  const existing = await productRepository.listProductImages(productId);
  if (existing.length + files.length > MAX_IMAGES_PER_PRODUCT) {
    throw new BadRequestError(
      `A product can have at most ${MAX_IMAGES_PER_PRODUCT} images (currently ${existing.length})`,
    );
  }

  const processed: Array<{
    storageKey: string;
    mimeType: string;
    byteSize: number;
    width: number;
    height: number;
  }> = [];

  try {
    for (const file of files) {
      processed.push(await processAndStoreImage(file.buffer));
    }
  } catch (err) {
    await Promise.allSettled(processed.map((img) => deleteStoredImage(img.storageKey)));
    throw err;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const hasCover = existing.some((img) => img.isCover);
    const maxSort = existing.reduce((max, img) => Math.max(max, img.sortOrder), -1);
    const inserted = await productRepository.insertProductImages(
      productId,
      processed.map((img, idx) => ({
        ...img,
        isCover: !hasCover && idx === 0,
        sortOrder: maxSort + idx + 1,
      })),
      client,
    );

    await auditLogRepository.createAuditLog(
      {
        actorUserId: wholesalerId,
        action: 'PRODUCT_IMAGES_UPLOADED',
        entityType: 'product',
        entityId: productId,
        metadata: { count: inserted.length },
      },
      client,
    );

    await client.query('COMMIT');
    return productRepository.listProductImages(productId);
  } catch (err) {
    await client.query('ROLLBACK');
    await Promise.allSettled(processed.map((img) => deleteStoredImage(img.storageKey)));
    throw err;
  } finally {
    client.release();
  }
}

export async function setCoverImage(
  wholesalerId: string,
  productId: string,
  imageId: string,
): Promise<ProductImageRecord[]> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const state = await productRepository.findProductOwnershipState(productId, client);
    if (!state || state.isDeleted) {
      throw new NotFoundError('Product not found');
    }
    if (state.wholesalerId !== wholesalerId) {
      throw new ForbiddenError('You do not have permission to manage images for this product');
    }

    const updated = await productRepository.setCoverProductImage(productId, imageId, client);
    if (!updated) {
      throw new NotFoundError('Product image not found');
    }

    await auditLogRepository.createAuditLog(
      {
        actorUserId: wholesalerId,
        action: 'PRODUCT_COVER_IMAGE_UPDATED',
        entityType: 'product',
        entityId: productId,
        metadata: { imageId },
      },
      client,
    );

    await client.query('COMMIT');
    return productRepository.listProductImages(productId);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function removeProductImage(
  wholesalerId: string,
  productId: string,
  imageId: string,
): Promise<ProductImageRecord[]> {
  const client = await pool.connect();
  let deletedStorageKey: string | null = null;
  try {
    await client.query('BEGIN');
    const state = await productRepository.findProductOwnershipState(productId, client);
    if (!state || state.isDeleted) {
      throw new NotFoundError('Product not found');
    }
    if (state.wholesalerId !== wholesalerId) {
      throw new ForbiddenError('You do not have permission to manage images for this product');
    }

    const deleted = await productRepository.deleteProductImage(productId, imageId, client);
    if (!deleted) {
      throw new NotFoundError('Product image not found');
    }
    deletedStorageKey = deleted.storageKey;

    await auditLogRepository.createAuditLog(
      {
        actorUserId: wholesalerId,
        action: 'PRODUCT_IMAGE_DELETED',
        entityType: 'product',
        entityId: productId,
        metadata: { imageId },
      },
      client,
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  if (deletedStorageKey) {
    await deleteStoredImage(deletedStorageKey);
  }
  return productRepository.listProductImages(productId);
}

export async function getAuthorizedMediaPath(
  actor: PublicUser,
  storageKey: string,
): Promise<string> {
  const access = await productRepository.findMediaAccessByStorageKey(storageKey);
  if (!access) {
    throw new NotFoundError('Image not found');
  }

  const isPublicActive = !access.isDeleted && access.wholesalerIsActive;
  const isOwnerOrAdmin = actor.role === 'ADMIN' || actor.id === access.wholesalerId;
  if (!isPublicActive && !isOwnerOrAdmin) {
    throw new NotFoundError('Image not found');
  }

  return resolveStoragePath(storageKey);
}
