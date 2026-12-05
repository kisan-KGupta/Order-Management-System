import type { Pool, PoolClient } from 'pg';
import { pool } from '../config/database.js';
import type { Product } from '../types/product.js';

type Queryable = Pool | PoolClient;

interface ProductRow {
  category?: string;
  image_key?: string | null;
  cover_image_key?: string | null;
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

interface ProductImageRow {
  id: string;
  product_id: string;
  storage_key: string;
  mime_type: string;
  byte_size: number;
  width: number;
  height: number;
  is_cover: boolean;
  sort_order: number;
  created_at: Date;
}

const COVER_IMAGE_SUBQUERY = `(SELECT pi.storage_key FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_cover DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS cover_image_key`;

function toProductImage(row: ProductImageRow) {
  return {
    id: row.id,
    productId: row.product_id,
    url: `/api/products/media/${row.storage_key}`,
    mimeType: row.mime_type,
    byteSize: Number(row.byte_size),
    width: Number(row.width),
    height: Number(row.height),
    isCover: row.is_cover,
    sortOrder: Number(row.sort_order),
    createdAt: row.created_at.toISOString(),
  };
}

function toProduct(row: ProductRow): Product {
  return {
    id: row.id,
    wholesalerId: row.wholesaler_id,
    ...(row.wholesaler_name !== undefined ? { wholesalerName: row.wholesaler_name } : {}),
    sku: row.sku,
    category: row.category ?? 'General',
    imageKey: row.image_key ?? null,
    coverImageUrl: row.cover_image_key ? `/api/products/media/${row.cover_image_key}` : null,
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
    category?: string;
  },
  db: Queryable = pool,
): Promise<Product> {
  const result = await db.query<ProductRow>(
    `INSERT INTO products (wholesaler_id, sku, name, description, price, stock_quantity, category)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, wholesaler_id, category, image_key, sku, name, description, price, stock_quantity, created_at, updated_at`,
    [
      params.wholesalerId,
      params.sku,
      params.name,
      params.description,
      params.price,
      params.stockQuantity,
      params.category ?? 'General',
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
    `SELECT p.id, p.wholesaler_id, u.full_name AS wholesaler_name, p.category, p.image_key, ${COVER_IMAGE_SUBQUERY}, p.sku, p.name, p.description, p.price, p.stock_quantity, p.created_at, p.updated_at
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
    category?: string;
    sort?: string;
    archived?: boolean;
    page: number;
    limit: number;
  },
  db: Queryable = pool,
): Promise<{ items: Product[]; total: number }> {
  const conditions: string[] = [
    filters.archived ? 'p.deleted_at IS NOT NULL' : 'p.deleted_at IS NULL',
    'u.is_active = TRUE',
  ];
  const values: unknown[] = [];

  if (filters.wholesalerId !== undefined) {
    values.push(filters.wholesalerId);
    conditions.push(`p.wholesaler_id = $${values.length}`);
  }

  if (filters.search !== undefined && filters.search.length > 0) {
    values.push(`%${filters.search}%`);
    conditions.push(`(p.name ILIKE $${values.length} OR p.sku ILIKE $${values.length})`);
  }

  if (filters.category) {
    values.push(filters.category);
    conditions.push(`p.category = $${values.length}`);
  }
  const orderBy =
    filters.sort === 'price-low'
      ? 'p.price ASC, p.id ASC'
      : filters.sort === 'price-high'
        ? 'p.price DESC, p.id ASC'
        : filters.sort === 'name'
          ? 'p.name ASC, p.id ASC'
          : 'p.id ASC';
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
    `SELECT p.id, p.wholesaler_id, u.full_name AS wholesaler_name, p.category, p.image_key, ${COVER_IMAGE_SUBQUERY}, p.sku, p.name, p.description, p.price, p.stock_quantity, p.created_at, p.updated_at
     FROM products p
     INNER JOIN users u ON u.id = p.wholesaler_id
     ${whereClause}
     ORDER BY ${orderBy}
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
    category?: string;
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

  if (updates.category !== undefined) {
    values.push(updates.category);
    setClauses.push(`category = $${values.length}`);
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
     RETURNING id, wholesaler_id, category, image_key, sku, name, description, price, stock_quantity, created_at, updated_at`,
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
     RETURNING id, wholesaler_id, category, image_key, sku, name, description, price, stock_quantity, created_at, updated_at`,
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
            p.category, p.image_key, p.sku, p.name, p.description, p.price, p.stock_quantity, p.created_at, p.updated_at, p.deleted_at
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
     RETURNING id, wholesaler_id, category, image_key, sku, name, description, price, stock_quantity, created_at, updated_at`,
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
     RETURNING id, wholesaler_id, category, image_key, sku, name, description, price, stock_quantity, created_at, updated_at`,
    [productId, quantity],
  );

  const row = result.rows[0];
  return row ? toProduct(row) : null;
}

export async function catalogueFilters() {
  const rows = await pool.query<{ id: string; name: string; category: string }>(
    `SELECT DISTINCT u.id,u.full_name AS name,p.category FROM users u JOIN products p ON u.id=p.wholesaler_id
     WHERE u.is_active AND p.deleted_at IS NULL ORDER BY name,u.id,p.category`,
  );
  return {
    suppliers: Object.fromEntries(rows.rows.map((r) => [r.id, r.name])),
    categories: [...new Set(rows.rows.map((r) => r.category))].sort(),
  };
}

export async function listProductImages(productId: string, db: Queryable = pool) {
  const res = await db.query<ProductImageRow>(
    `SELECT id, product_id, storage_key, mime_type, byte_size, width, height, is_cover, sort_order, created_at
     FROM product_images
     WHERE product_id = $1
     ORDER BY is_cover DESC, sort_order ASC, id ASC`,
    [productId],
  );
  return res.rows.map(toProductImage);
}

export async function insertProductImages(
  productId: string,
  images: Array<{
    storageKey: string;
    mimeType: string;
    byteSize: number;
    width: number;
    height: number;
    isCover: boolean;
    sortOrder: number;
  }>,
  client: PoolClient,
) {
  const inserted = [];
  for (const img of images) {
    const res = await client.query<ProductImageRow>(
      `INSERT INTO product_images (product_id, storage_key, mime_type, byte_size, width, height, is_cover, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, product_id, storage_key, mime_type, byte_size, width, height, is_cover, sort_order, created_at`,
      [
        productId,
        img.storageKey,
        img.mimeType,
        img.byteSize,
        img.width,
        img.height,
        img.isCover,
        img.sortOrder,
      ],
    );
    if (res.rows[0]) {
      inserted.push(toProductImage(res.rows[0]));
    }
  }
  return inserted;
}

export async function setCoverProductImage(
  productId: string,
  imageId: string,
  client: PoolClient,
): Promise<boolean> {
  const exists = await client.query<{ id: string }>(
    `SELECT id FROM product_images WHERE id = $1 AND product_id = $2`,
    [imageId, productId],
  );
  if (exists.rows.length === 0) {
    return false;
  }
  await client.query(`UPDATE product_images SET is_cover = FALSE WHERE product_id = $1`, [
    productId,
  ]);
  await client.query(
    `UPDATE product_images SET is_cover = TRUE WHERE id = $1 AND product_id = $2`,
    [imageId, productId],
  );
  return true;
}

export async function deleteProductImage(
  productId: string,
  imageId: string,
  client: PoolClient,
): Promise<{ storageKey: string; wasCover: boolean } | null> {
  const deleted = await client.query<{ storage_key: string; is_cover: boolean }>(
    `DELETE FROM product_images
     WHERE id = $1 AND product_id = $2
     RETURNING storage_key, is_cover`,
    [imageId, productId],
  );
  const row = deleted.rows[0];
  if (!row) {
    return null;
  }
  if (row.is_cover) {
    await client.query(
      `UPDATE product_images
       SET is_cover = TRUE
       WHERE id = (
         SELECT id FROM product_images
         WHERE product_id = $1
         ORDER BY sort_order ASC, id ASC
         LIMIT 1
       )`,
      [productId],
    );
  }
  return { storageKey: row.storage_key, wasCover: row.is_cover };
}

export async function findMediaAccessByStorageKey(
  storageKey: string,
  db: Queryable = pool,
): Promise<{ wholesalerId: string; isDeleted: boolean; wholesalerIsActive: boolean } | null> {
  const res = await db.query<{
    wholesaler_id: string;
    deleted_at: Date | null;
    is_active: boolean;
  }>(
    `SELECT p.wholesaler_id, p.deleted_at, u.is_active
     FROM product_images pi
     INNER JOIN products p ON p.id = pi.product_id
     INNER JOIN users u ON u.id = p.wholesaler_id
     WHERE pi.storage_key = $1`,
    [storageKey],
  );
  const row = res.rows[0];
  if (!row) {
    return null;
  }
  return {
    wholesalerId: row.wholesaler_id,
    isDeleted: row.deleted_at !== null,
    wholesalerIsActive: row.is_active,
  };
}
