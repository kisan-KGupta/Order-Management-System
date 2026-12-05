import type { Pool, PoolClient } from 'pg';
import { pool } from '../config/database.js';
import type {
  Order,
  OrderCustomerSummary,
  OrderItem,
  OrderStatus,
  OrderStatusHistoryEntry,
} from '../types/order.js';

type Queryable = Pool | PoolClient;

interface OrderRow {
  id: string;
  customer_id: string;
  wholesaler_id: string;
  wholesaler_name?: string;
  status: OrderStatus;
  total_amount: string;
  idempotency_key: string | null;
  created_at: Date;
  updated_at: Date;
  customer_full_name?: string;
  customer_email?: string;
}

interface OrderItemRow {
  name?: string;
  sku?: string;
  image_key?: string | null;
  cover_image_key?: string | null;
  id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  unit_price: string;
  line_total: string;
}

interface OrderStatusHistoryRow {
  id: string;
  order_id: string;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  changed_by_user_id: string;
  note: string;
  created_at: Date;
}

function toOrder(row: OrderRow, items?: OrderItem[]): Order {
  const order: Order = {
    id: row.id,
    customerId: row.customer_id,
    wholesalerId: row.wholesaler_id,
    ...(row.wholesaler_name !== undefined ? { wholesalerName: row.wholesaler_name } : {}),
    status: row.status,
    totalAmount: row.total_amount,
    idempotencyKey: row.idempotency_key,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };

  if (items !== undefined) {
    order.items = items;
  }

  if (row.customer_full_name !== undefined && row.customer_email !== undefined) {
    order.customer = {
      id: row.customer_id,
      fullName: row.customer_full_name,
      email: row.customer_email,
    };
  }

  return order;
}

function toOrderItem(row: OrderItemRow): OrderItem {
  return {
    id: row.id,
    orderId: row.order_id,
    ...(row.name
      ? {
          name: row.name,
          sku: row.sku,
          imageKey: row.image_key,
          coverImageUrl: row.cover_image_key
            ? `/api/products/media/${row.cover_image_key}`
            : null,
        }
      : {}),
    productId: row.product_id,
    quantity: Number(row.quantity),
    unitPrice: row.unit_price,
    lineTotal: row.line_total,
  };
}

function toStatusHistory(row: OrderStatusHistoryRow): OrderStatusHistoryEntry {
  return {
    id: row.id,
    orderId: row.order_id,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    changedByUserId: row.changed_by_user_id,
    note: row.note,
    createdAt: row.created_at.toISOString(),
  };
}

export async function createOrder(
  params: {
    customerId: string;
    wholesalerId: string;
    totalAmount: string;
    idempotencyKey: string | null;
  },
  client: PoolClient,
): Promise<Order> {
  const result = await client.query<OrderRow>(
    `INSERT INTO orders (customer_id, wholesaler_id, status, total_amount, idempotency_key)
     VALUES ($1, $2, 'PENDING', $3, $4)
     RETURNING id, customer_id, wholesaler_id, status, total_amount, idempotency_key, created_at, updated_at`,
    [params.customerId, params.wholesalerId, params.totalAmount, params.idempotencyKey],
  );

  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to create order record');
  }
  return toOrder(row);
}

export async function createOrderItems(
  orderId: string,
  items: Array<{
    productId: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
  }>,
  client: PoolClient,
): Promise<OrderItem[]> {
  const created: OrderItem[] = [];

  for (const item of items) {
    const result = await client.query<OrderItemRow>(
      `INSERT INTO order_items (order_id, product_id, quantity, unit_price, line_total)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, order_id, product_id, quantity, unit_price, line_total`,
      [orderId, item.productId, item.quantity, item.unitPrice, item.lineTotal],
    );
    const row = result.rows[0];
    if (!row) {
      throw new Error('Failed to create order item record');
    }
    created.push(toOrderItem(row));
  }

  return created;
}

export async function findOrderItemsByOrderId(
  orderId: string,
  db: Queryable = pool,
): Promise<OrderItem[]> {
  const result = await db.query<OrderItemRow>(
    `SELECT i.id, i.order_id, i.product_id, i.quantity, i.unit_price, i.line_total, p.name, p.sku, p.image_key,
            (SELECT pi.storage_key FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_cover DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS cover_image_key
     FROM order_items i JOIN products p ON p.id = i.product_id
     WHERE order_id = $1
     ORDER BY product_id ASC`,
    [orderId],
  );

  return result.rows.map(toOrderItem);
}

export async function findOrderByCustomerAndIdempotencyKey(
  customerId: string,
  idempotencyKey: string,
  db: Queryable = pool,
): Promise<Order | null> {
  const result = await db.query<OrderRow>(
    `SELECT id, customer_id, wholesaler_id, status, total_amount, idempotency_key, created_at, updated_at
     FROM orders
     WHERE customer_id = $1 AND idempotency_key = $2`,
    [customerId, idempotencyKey],
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  const items = await findOrderItemsByOrderId(row.id, db);
  return toOrder(row, items);
}

export async function findOrderById(
  orderId: string,
  includeCustomerInfo: boolean,
  db: Queryable = pool,
): Promise<Order | null> {
  const selectFields = includeCustomerInfo
    ? `o.id, o.customer_id, o.wholesaler_id, w.full_name AS wholesaler_name, o.status, o.total_amount, o.idempotency_key, o.created_at, o.updated_at,
       u.full_name AS customer_full_name, u.email AS customer_email`
    : `o.id, o.customer_id, o.wholesaler_id, w.full_name AS wholesaler_name, o.status, o.total_amount, o.idempotency_key, o.created_at, o.updated_at`;
  const joinClause = includeCustomerInfo
    ? 'INNER JOIN users w ON w.id = o.wholesaler_id INNER JOIN users u ON u.id = o.customer_id'
    : 'INNER JOIN users w ON w.id = o.wholesaler_id';

  const result = await db.query<OrderRow>(
    `SELECT ${selectFields}
     FROM orders o
     ${joinClause}
     WHERE o.id = $1`,
    [orderId],
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  const items = await findOrderItemsByOrderId(row.id, db);
  return toOrder(row, items);
}

export async function findOrderForUpdate(
  orderId: string,
  client: PoolClient,
): Promise<Order | null> {
  const result = await client.query<OrderRow>(
    `SELECT id, customer_id, wholesaler_id, status, total_amount, idempotency_key, created_at, updated_at
     FROM orders
     WHERE id = $1
     FOR UPDATE`,
    [orderId],
  );

  const row = result.rows[0];
  return row ? toOrder(row) : null;
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus,
  client: PoolClient,
): Promise<Order | null> {
  const result = await client.query<OrderRow>(
    `UPDATE orders
     SET status = $2, updated_at = NOW()
     WHERE id = $1
     RETURNING id, customer_id, wholesaler_id, status, total_amount, idempotency_key, created_at, updated_at`,
    [orderId, status],
  );

  const row = result.rows[0];
  return row ? toOrder(row) : null;
}

export async function insertOrderStatusHistory(
  params: {
    orderId: string;
    fromStatus: OrderStatus | null;
    toStatus: OrderStatus;
    changedByUserId: string;
    note: string;
  },
  client: PoolClient,
): Promise<OrderStatusHistoryEntry> {
  const result = await client.query<OrderStatusHistoryRow>(
    `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by_user_id, note)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, order_id, from_status, to_status, changed_by_user_id, note, created_at`,
    [params.orderId, params.fromStatus, params.toStatus, params.changedByUserId, params.note],
  );

  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to create order status history record');
  }
  return toStatusHistory(row);
}

export async function listOrderStatusHistory(
  orderId: string,
  db: Queryable = pool,
): Promise<OrderStatusHistoryEntry[]> {
  const result = await db.query<OrderStatusHistoryRow>(
    `SELECT id, order_id, from_status, to_status, changed_by_user_id, note, created_at
     FROM order_status_history
     WHERE order_id = $1
     ORDER BY created_at ASC, id ASC`,
    [orderId],
  );

  return result.rows.map(toStatusHistory);
}

export async function listOrders(
  filters: {
    customerId?: string;
    wholesalerId?: string;
    orderId?: string;
    status?: OrderStatus;
    page: number;
    limit: number;
  },
  includeCustomerInfo: boolean,
  db: Queryable = pool,
): Promise<{ items: Order[]; total: number }> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (filters.customerId !== undefined) {
    values.push(filters.customerId);
    conditions.push(`o.customer_id = $${values.length}`);
  }

  if (filters.wholesalerId !== undefined) {
    values.push(filters.wholesalerId);
    conditions.push(`o.wholesaler_id = $${values.length}`);
  }

  if (filters.orderId) {
    values.push(filters.orderId);
    conditions.push(`o.id = $${values.length}`);
  }
  if (filters.status !== undefined) {
    values.push(filters.status);
    conditions.push(`o.status = $${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRes = await db.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM orders o ${whereClause}`,
    values,
  );
  const total = countRes.rows[0]?.total ?? 0;

  const offset = (filters.page - 1) * filters.limit;
  const listValues = [...values, filters.limit, offset];
  const limitParam = `$${values.length + 1}`;
  const offsetParam = `$${values.length + 2}`;

  const selectFields = includeCustomerInfo
    ? `o.id, o.customer_id, o.wholesaler_id, w.full_name AS wholesaler_name, o.status, o.total_amount, o.idempotency_key, o.created_at, o.updated_at,
       u.full_name AS customer_full_name, u.email AS customer_email`
    : `o.id, o.customer_id, o.wholesaler_id, w.full_name AS wholesaler_name, o.status, o.total_amount, o.idempotency_key, o.created_at, o.updated_at`;
  const joinClause = includeCustomerInfo
    ? 'INNER JOIN users w ON w.id = o.wholesaler_id INNER JOIN users u ON u.id = o.customer_id'
    : 'INNER JOIN users w ON w.id = o.wholesaler_id';

  const rowsRes = await db.query<OrderRow>(
    `SELECT ${selectFields}
     FROM orders o
     ${joinClause}
     ${whereClause}
     ORDER BY o.created_at DESC, o.id DESC
     LIMIT ${limitParam} OFFSET ${offsetParam}`,
    listValues,
  );

  return {
    items: rowsRes.rows.map((row) => toOrder(row)),
    total,
  };
}

export async function listWholesalerCustomers(
  wholesalerId: string,
  db: Queryable = pool,
): Promise<OrderCustomerSummary[]> {
  const result = await db.query<{ id: string; full_name: string; email: string }>(
    `SELECT DISTINCT u.id, u.full_name, u.email
     FROM users u
     INNER JOIN orders o ON o.customer_id = u.id
     WHERE o.wholesaler_id = $1
     ORDER BY u.id ASC`,
    [wholesalerId],
  );

  return result.rows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
  }));
}
