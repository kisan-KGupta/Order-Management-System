import { pool } from '../config/database.js';
import * as auditLogRepository from '../repositories/auditLogRepository.js';
import * as productRepository from '../repositories/productRepository.js';
import * as stockMovementRepository from '../repositories/stockMovementRepository.js';
import type { PublicUser } from '../types/auth.js';
import type { Product, StockMovement } from '../types/product.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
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
  return product;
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

    const deleted = await productRepository.softDeleteOwnedProduct(
      productId,
      wholesalerId,
      client,
    );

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
