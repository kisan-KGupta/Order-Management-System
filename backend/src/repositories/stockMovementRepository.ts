import type { Pool, PoolClient } from 'pg';
import { pool } from '../config/database.js';
import type { StockMovement, StockMovementType } from '../types/product.js';

type Queryable = Pool | PoolClient;

interface StockMovementRow {
  id: string;
  product_id: string;
  order_id: string | null;
  actor_user_id: string;
  movement_type: StockMovementType;
  quantity_delta: number;
  balance_after: number;
  reason: string;
  created_at: Date;
}

function toStockMovement(row: StockMovementRow): StockMovement {
  return {
    id: row.id,
    productId: row.product_id,
    orderId: row.order_id,
    actorUserId: row.actor_user_id,
    movementType: row.movement_type,
    quantityDelta: Number(row.quantity_delta),
    balanceAfter: Number(row.balance_after),
    reason: row.reason,
    createdAt: row.created_at.toISOString(),
  };
}

export async function createStockMovement(
  params: {
    productId: string;
    orderId?: string | null;
    actorUserId: string;
    movementType: StockMovementType;
    quantityDelta: number;
    balanceAfter: number;
    reason: string;
  },
  db: Queryable = pool,
): Promise<StockMovement> {
  const result = await db.query<StockMovementRow>(
    `INSERT INTO stock_movements (
       product_id, order_id, actor_user_id, movement_type, quantity_delta, balance_after, reason
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, product_id, order_id, actor_user_id, movement_type, quantity_delta, balance_after, reason, created_at`,
    [
      params.productId,
      params.orderId ?? null,
      params.actorUserId,
      params.movementType,
      params.quantityDelta,
      params.balanceAfter,
      params.reason,
    ],
  );

  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to create stock movement record');
  }
  return toStockMovement(row);
}

export async function listStockMovementsByProduct(
  params: {
    productId: string;
    page: number;
    limit: number;
  },
  db: Queryable = pool,
): Promise<{ items: StockMovement[]; total: number }> {
  const countRes = await db.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM stock_movements
     WHERE product_id = $1`,
    [params.productId],
  );
  const total = countRes.rows[0]?.total ?? 0;

  const offset = (params.page - 1) * params.limit;
  const rowsRes = await db.query<StockMovementRow>(
    `SELECT id, product_id, order_id, actor_user_id, movement_type, quantity_delta, balance_after, reason, created_at
     FROM stock_movements
     WHERE product_id = $1
     ORDER BY created_at DESC, id DESC
     LIMIT $2 OFFSET $3`,
    [params.productId, params.limit, offset],
  );

  return {
    items: rowsRes.rows.map(toStockMovement),
    total,
  };
}
