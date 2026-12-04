import type { Pool, PoolClient } from 'pg';
import { pool } from '../config/database.js';
import type { Product } from '../types/product.js';

type Queryable = Pool | PoolClient;

interface ProductRow {
  id: string;
  wholesaler_id: string;
  wholesaler_name?: string;
  wholesaler_is_active?: boolean;
  sku: string;
  name: string;
  description: string;
  price: string;
  stock_quantity: number;
  created_at: Date;
  updated_at: Date;
  deleted_at?: Date | null;
}

function toProduct(row: ProductRow): Product {
  return {
    id: row.id,
    wholesalerId: row.wholesaler_id,
    ...(row.wholesaler_name !== undefined ? { wholesalerName: row.wholesaler_name } : {}),
    sku: row.sku,
    name: row.name,
    description: row.description,
    price: row.price,
    stockQuantity: Number(row.stock_quantity),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function createProduct(
  params: {
    wholesalerId: string;
    sku: string;
    name: string;
    description: string;
    price: string;
    stockQuantity: number;
  },
  db: Queryable = pool,
): Promise<Product> {
  const result = await db.query<ProductRow>(
    `INSERT INTO products (wholesaler_id, sku, name, description, price, stock_quantity)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, wholesaler_id, sku, name, description, price, stock_quantity, created_at, updated_at`,
    [
      params.wholesalerId,
      params.sku,
      params.name,
      params.description,
      params.price,
      params.stockQuantity,
    ],
  );

  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to create product record');
  }
  return toProduct(row);
}

export async function findActiveProductById(
  productId: string,
  db: Queryable = pool,
): Promise<Product | null> {
  const result = await db.query<ProductRow>(
    `SELECT p.id, p.wholesaler_id, u.full_name AS wholesaler_name, p.sku, p.name, p.description, p.price, p.stock_quantity, p.created_at, p.updated_at
     FROM products p
     INNER JOIN users u ON u.id = p.wholesaler_id
     WHERE p.id = $1 AND p.deleted_at IS NULL AND u.is_active = TRUE`,
    [productId],
  );

  const row = result.rows[0];
  return row ? toProduct(row) : null;
}

export async function findProductOwnershipState(
  productId: string,
  db: Queryable = pool,
): Promise<{ id: string; wholesalerId: string; isDeleted: boolean } | null> {
  const result = await db.query<{
    id: string;
    wholesaler_id: string;
    deleted_at: Date | null;
  }>(
    `SELECT id, wholesaler_id, deleted_at
     FROM products
     WHERE id = $1`,
    [productId],
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    wholesalerId: row.wholesaler_id,
    isDeleted: row.deleted_at !== null,
  };
}

export async function findProductForUpdate(
  productId: string,
  client: PoolClient,
): Promise<(Product & { isDeleted: boolean }) | null> {
  const result = await dbQueryForUpdate(productId, client);
  const row = result.rows[0];
  if (!row) {
    return null;
  }

  return {
    ...toProduct(row),
    isDeleted: row.deleted_at !== null,
  };
}

function dbQueryForUpdate(productId: string, client: PoolClient) {
  return client.query<ProductRow>(
    `SELECT id, wholesaler_id, sku, name, description, price, stock_quantity, created_at, updated_at, deleted_at
     FROM products
     WHERE id = $1
     FOR UPDATE`,
    [productId],
  );
}

export async function listActiveProducts(
  filters: {
    wholesalerId?: string;
    search?: string;
    inStock?: boolean;
    page: number;
    limit: number;
  },
  db: Queryable = pool,
): Promise<{ items: Product[]; total: number }> {
  const conditions: string[] = ['p.deleted_at IS NULL', 'u.is_active = TRUE'];
  const values: unknown[] = [];

  if (filters.wholesalerId !== undefined) {
    values.push(filters.wholesalerId);
    conditions.push(`p.wholesaler_id = $${values.length}`);
  }

  if (filters.search !== undefined && filters.search.length > 0) {
    values.push(`%${filters.search}%`);
    conditions.push(`(p.name ILIKE $${values.length} OR p.sku ILIKE $${values.length})`);
  }

  if (filters.inStock === true) {
    conditions.push('p.stock_quantity > 0');
  } else if (filters.inStock === false) {
    conditions.push('p.stock_quantity = 0');
  }

  const whereClause = `WHERE ${conditions.join(' AND ')}`;

  const countRes = await db.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM products p
     INNER JOIN users u ON u.id = p.wholesaler_id
     ${whereClause}`,
    values,
  );
  const total = countRes.rows[0]?.total ?? 0;

  const offset = (filters.page - 1) * filters.limit;
  const listValues = [...values, filters.limit, offset];
  const limitParam = `$${values.length + 1}`;
  const offsetParam = `$${values.length + 2}`;

  const rowsRes = await db.query<ProductRow>(
    `SELECT p.id, p.wholesaler_id, u.full_name AS wholesaler_name, p.sku, p.name, p.description, p.price, p.stock_quantity, p.created_at, p.updated_at
     FROM products p
     INNER JOIN users u ON u.id = p.wholesaler_id
     ${whereClause}
     ORDER BY p.id ASC
     LIMIT ${limitParam} OFFSET ${offsetParam}`,
    listValues,
  );

  return {
    items: rowsRes.rows.map(toProduct),
    total,
  };
}

export async function updateOwnedProduct(
  productId: string,
  wholesalerId: string,
  updates: {
    name?: string;
    description?: string;
    price?: string;
  },
  db: Queryable = pool,
): Promise<Product | null> {
  const setClauses: string[] = [];
  const values: unknown[] = [productId, wholesalerId];

  if (updates.name !== undefined) {
    values.push(updates.name);
    setClauses.push(`name = $${values.length}`);
  }

  if (updates.description !== undefined) {
    values.push(updates.description);
    setClauses.push(`description = $${values.length}`);
  }

  if (updates.price !== undefined) {
    values.push(updates.price);
    setClauses.push(`price = $${values.length}`);
  }

  setClauses.push('updated_at = NOW()');

  const result = await db.query<ProductRow>(
    `UPDATE products
     SET ${setClauses.join(', ')}
     WHERE id = $1 AND wholesaler_id = $2 AND deleted_at IS NULL
     RETURNING id, wholesaler_id, sku, name, description, price, stock_quantity, created_at, updated_at`,
    values,
  );

  const row = result.rows[0];
  return row ? toProduct(row) : null;
}

export async function softDeleteOwnedProduct(
  productId: string,
  wholesalerId: string,
  db: Queryable = pool,
): Promise<boolean> {
  const result = await db.query<{ id: string }>(
    `UPDATE products
     SET deleted_at = NOW(), updated_at = NOW()
     WHERE id = $1 AND wholesaler_id = $2 AND deleted_at IS NULL
     RETURNING id`,
    [productId, wholesalerId],
  );

  return result.rows.length > 0;
}

export async function updateOwnedProductStock(
  productId: string,
  wholesalerId: string,
  newStockQuantity: number,
  client: PoolClient,
): Promise<Product | null> {
  const result = await client.query<ProductRow>(
    `UPDATE products
     SET stock_quantity = $3, updated_at = NOW()
     WHERE id = $1 AND wholesaler_id = $2 AND deleted_at IS NULL
     RETURNING id, wholesaler_id, sku, name, description, price, stock_quantity, created_at, updated_at`,
    [productId, wholesalerId, newStockQuantity],
  );

  const row = result.rows[0];
  return row ? toProduct(row) : null;
}

export async function lockProductsByIdsForUpdate(
  productIds: string[],
  client: PoolClient,
): Promise<Array<Product & { isDeleted: boolean; wholesalerIsActive: boolean }>> {
  const result = await client.query<ProductRow>(
    `SELECT p.id, p.wholesaler_id, u.full_name AS wholesaler_name, u.is_active AS wholesaler_is_active,
            p.sku, p.name, p.description, p.price, p.stock_quantity, p.created_at, p.updated_at, p.deleted_at
     FROM products p
     INNER JOIN users u ON u.id = p.wholesaler_id
     WHERE p.id = ANY($1::bigint[])
     ORDER BY p.id ASC
     FOR UPDATE OF p`,
    [productIds],
  );

  return result.rows.map((row) => ({
    ...toProduct(row),
    isDeleted: row.deleted_at !== null,
    wholesalerIsActive: row.wholesaler_is_active ?? false,
  }));
}

export async function deductActiveProductStock(
  productId: string,
  quantity: number,
  client: PoolClient,
): Promise<Product | null> {
  const result = await client.query<ProductRow>(
    `UPDATE products
     SET stock_quantity = stock_quantity - $2, updated_at = NOW()
     WHERE id = $1 AND deleted_at IS NULL AND stock_quantity >= $2
     RETURNING id, wholesaler_id, sku, name, description, price, stock_quantity, created_at, updated_at`,
    [productId, quantity],
  );

  const row = result.rows[0];
  return row ? toProduct(row) : null;
}

export async function restoreProductStock(
  productId: string,
  quantity: number,
  client: PoolClient,
): Promise<Product | null> {
  const result = await client.query<ProductRow>(
    `UPDATE products
     SET stock_quantity = stock_quantity + $2, updated_at = NOW()
     WHERE id = $1
     RETURNING id, wholesaler_id, sku, name, description, price, stock_quantity, created_at, updated_at`,
    [productId, quantity],
  );

  const row = result.rows[0];
  return row ? toProduct(row) : null;
}
