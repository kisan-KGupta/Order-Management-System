import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface StoredUser {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  role: 'ADMIN' | 'WHOLESALER' | 'CUSTOMER';
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

interface StoredSession {
  sid: string;
  user_id: string;
  data: { csrfToken: string };
  expires_at: Date;
  created_at: Date;
}

interface StoredProduct {
  id: string;
  wholesaler_id: string;
  sku: string;
  name: string;
  description: string;
  price: string;
  stock_quantity: number;
  deleted_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface StoredStockMovement {
  id: string;
  product_id: string;
  order_id: string | null;
  actor_user_id: string;
  movement_type: 'INITIAL' | 'ADJUSTMENT' | 'ORDER_DEDUCTION' | 'ORDER_CANCELLATION';
  quantity_delta: number;
  balance_after: number;
  reason: string;
  created_at: Date;
}

interface StoredAuditLog {
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: unknown;
}

const mockState = vi.hoisted(() => {
  const users: StoredUser[] = [];
  const sessions: StoredSession[] = [];
  const products: StoredProduct[] = [];
  const stockMovements: StoredStockMovement[] = [];
  const auditLogs: StoredAuditLog[] = [];
  let nextUserId = 1;
  let nextProductId = 1;
  let nextMovementId = 1;

  function reset() {
    users.length = 0;
    sessions.length = 0;
    products.length = 0;
    stockMovements.length = 0;
    auditLogs.length = 0;
    nextUserId = 1;
    nextProductId = 1;
    nextMovementId = 1;
  }

  async function executeQuery(sql: string, params: unknown[] = []) {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (normalized === 'BEGIN' || normalized === 'COMMIT' || normalized === 'ROLLBACK') {
      return { rows: [], rowCount: 0 };
    }

    if (normalized === 'SELECT 1') {
      return { rows: [{ '?column?': 1 }], rowCount: 1 };
    }

    if (normalized.includes('FROM users WHERE email = $1')) {
      const email = params[0] as string;
      const found = users.find((u) => u.email === email);
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }

    if (normalized.startsWith('INSERT INTO sessions')) {
      const [sid, userId, dataJson, expiresAt] = params as [string, string, string, Date];
      sessions.push({
        sid,
        user_id: userId,
        data: JSON.parse(dataJson) as { csrfToken: string },
        expires_at: expiresAt,
        created_at: new Date(),
      });
      return { rows: [], rowCount: 1 };
    }

    if (normalized.includes('FROM sessions s INNER JOIN users u ON u.id = s.user_id WHERE s.sid = $1')) {
      const sid = params[0] as string;
      const session = sessions.find((s) => s.sid === sid);
      if (!session) return { rows: [], rowCount: 0 };
      const user = users.find((u) => u.id === session.user_id);
      if (!user) return { rows: [], rowCount: 0 };
      return {
        rows: [
          {
            sid: session.sid,
            user_id: session.user_id,
            data: session.data,
            expires_at: session.expires_at,
            email: user.email,
            full_name: user.full_name,
            role: user.role,
            is_active: user.is_active,
            user_created_at: user.created_at,
          },
        ],
        rowCount: 1,
      };
    }

    if (normalized === 'DELETE FROM sessions WHERE sid = $1') {
      const sid = params[0] as string;
      for (let i = sessions.length - 1; i >= 0; i--) {
        if (sessions[i]?.sid === sid) sessions.splice(i, 1);
      }
      return { rows: [], rowCount: 1 };
    }

    if (normalized.startsWith('INSERT INTO products')) {
      const [wholesalerId, sku, name, description, price, stockQuantity] = params as [
        string,
        string,
        string,
        string,
        string,
        number,
      ];
      const duplicate = products.some(
        (p) => p.wholesaler_id === wholesalerId && p.sku === sku && p.deleted_at === null,
      );
      if (duplicate) {
        const err = new Error('duplicate key value violates unique constraint') as Error & {
          code: string;
        };
        err.code = '23505';
        throw err;
      }
      const now = new Date();
      const product: StoredProduct = {
        id: String(nextProductId++),
        wholesaler_id: wholesalerId,
        sku,
        name,
        description,
        price,
        stock_quantity: stockQuantity,
        deleted_at: null,
        created_at: now,
        updated_at: now,
      };
      products.push(product);
      return { rows: [product], rowCount: 1 };
    }

    if (normalized.includes('WHERE p.id = $1 AND p.deleted_at IS NULL AND u.is_active = TRUE')) {
      const id = params[0] as string;
      const found = products.find((p) => p.id === id && p.deleted_at === null);
      if (!found) return { rows: [], rowCount: 0 };
      const ws = users.find((u) => u.id === found.wholesaler_id && u.is_active);
      if (!ws) return { rows: [], rowCount: 0 };
      return { rows: [{ ...found, wholesaler_name: ws.full_name }], rowCount: 1 };
    }

    if (normalized.startsWith('SELECT id, wholesaler_id, deleted_at FROM products WHERE id = $1')) {
      const id = params[0] as string;
      const found = products.find((p) => p.id === id);
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }

    if (normalized.includes('FROM products WHERE id = $1 FOR UPDATE')) {
      const id = params[0] as string;
      const found = products.find((p) => p.id === id);
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }

    if (normalized.startsWith('SELECT COUNT(*)::int AS total FROM products')) {
      let filtered = products.filter((p) => {
        const ws = users.find((u) => u.id === p.wholesaler_id);
        return p.deleted_at === null && ws?.is_active;
      });
      let idx = 0;
      if (normalized.includes('wholesaler_id = $')) {
        const wid = params[idx++] as string;
        filtered = filtered.filter((p) => p.wholesaler_id === wid);
      }
      if (normalized.includes('ILIKE')) {
        const pattern = String(params[idx++] ?? '').replace(/%/g, '').toLowerCase();
        filtered = filtered.filter(
          (p) => p.name.toLowerCase().includes(pattern) || p.sku.toLowerCase().includes(pattern),
        );
      }
      if (normalized.includes('stock_quantity > 0')) {
        filtered = filtered.filter((p) => p.stock_quantity > 0);
      } else if (normalized.includes('stock_quantity = 0')) {
        filtered = filtered.filter((p) => p.stock_quantity === 0);
      }
      return { rows: [{ total: filtered.length }], rowCount: 1 };
    }

    if (normalized.includes('FROM products p INNER JOIN users u ON u.id = p.wholesaler_id WHERE p.deleted_at IS NULL')) {
      let filtered = products.filter((p) => {
        const ws = users.find((u) => u.id === p.wholesaler_id);
        return p.deleted_at === null && ws?.is_active;
      });
      let idx = 0;
      if (normalized.includes('wholesaler_id = $')) {
        const wid = params[idx++] as string;
        filtered = filtered.filter((p) => p.wholesaler_id === wid);
      }
      if (normalized.includes('ILIKE')) {
        const pattern = String(params[idx++] ?? '').replace(/%/g, '').toLowerCase();
        filtered = filtered.filter(
          (p) => p.name.toLowerCase().includes(pattern) || p.sku.toLowerCase().includes(pattern),
        );
      }
      if (normalized.includes('stock_quantity > 0')) {
        filtered = filtered.filter((p) => p.stock_quantity > 0);
      } else if (normalized.includes('stock_quantity = 0')) {
        filtered = filtered.filter((p) => p.stock_quantity === 0);
      }
      const limit = Number(params[idx++] ?? 20);
      const offset = Number(params[idx++] ?? 0);
      return {
        rows: filtered.slice(offset, offset + limit).map((p) => ({
          ...p,
          wholesaler_name: users.find((u) => u.id === p.wholesaler_id)?.full_name ?? '',
        })),
        rowCount: filtered.length,
      };
    }

    if (normalized.startsWith('UPDATE products SET deleted_at = NOW()')) {
      const [id, wholesalerId] = params as [string, string];
      const found = products.find(
        (p) => p.id === id && p.wholesaler_id === wholesalerId && p.deleted_at === null,
      );
      if (!found) return { rows: [], rowCount: 0 };
      found.deleted_at = new Date();
      found.updated_at = new Date();
      return { rows: [{ id: found.id }], rowCount: 1 };
    }

    if (normalized.startsWith('UPDATE products SET stock_quantity = $3')) {
      const [id, wholesalerId, newStock] = params as [string, string, number];
      const found = products.find(
        (p) => p.id === id && p.wholesaler_id === wholesalerId && p.deleted_at === null,
      );
      if (!found) return { rows: [], rowCount: 0 };
      if (newStock < 0) {
        const err = new Error('check constraint') as Error & { code: string };
        err.code = '23514';
        throw err;
      }
      found.stock_quantity = newStock;
      found.updated_at = new Date();
      return { rows: [found], rowCount: 1 };
    }

    if (normalized.startsWith('UPDATE products SET') && normalized.includes('WHERE id = $1 AND wholesaler_id = $2 AND deleted_at IS NULL')) {
      const [id, wholesalerId] = params as [string, string];
      const found = products.find(
        (p) => p.id === id && p.wholesaler_id === wholesalerId && p.deleted_at === null,
      );
      if (!found) return { rows: [], rowCount: 0 };

      let idx = 2;
      if (normalized.includes('name = $')) {
        found.name = params[idx++] as string;
      }
      if (normalized.includes('description = $')) {
        found.description = params[idx++] as string;
      }
      if (normalized.includes('price = $')) {
        found.price = params[idx++] as string;
      }
      found.updated_at = new Date();
      return { rows: [found], rowCount: 1 };
    }

    if (normalized.startsWith('INSERT INTO stock_movements')) {
      const [productId, orderId, actorUserId, movementType, quantityDelta, balanceAfter, reason] =
        params as [
          string,
          string | null,
          string,
          StoredStockMovement['movement_type'],
          number,
          number,
          string,
        ];
      const movement: StoredStockMovement = {
        id: String(nextMovementId++),
        product_id: productId,
        order_id: orderId,
        actor_user_id: actorUserId,
        movement_type: movementType,
        quantity_delta: quantityDelta,
        balance_after: balanceAfter,
        reason,
        created_at: new Date(),
      };
      stockMovements.push(movement);
      return { rows: [movement], rowCount: 1 };
    }

    if (normalized.startsWith('SELECT COUNT(*)::int AS total FROM stock_movements WHERE product_id = $1')) {
      const productId = params[0] as string;
      const filtered = stockMovements.filter((m) => m.product_id === productId);
      return { rows: [{ total: filtered.length }], rowCount: 1 };
    }

    if (normalized.includes('FROM stock_movements WHERE product_id = $1')) {
      const [productId, limit, offset] = params as [string, number, number];
      const filtered = stockMovements
        .filter((m) => m.product_id === productId)
        .sort((a, b) => Number(b.id) - Number(a.id));
      return { rows: filtered.slice(offset, offset + limit), rowCount: filtered.length };
    }

    if (normalized.startsWith('INSERT INTO audit_logs')) {
      const [actorUserId, action, entityType, entityId, metadataJson] = params as [
        string | null,
        string,
        string,
        string,
        string,
      ];
      auditLogs.push({
        actor_user_id: actorUserId,
        action,
        entity_type: entityType,
        entity_id: entityId,
        metadata: JSON.parse(metadataJson),
      });
      return { rows: [], rowCount: 1 };
    }

    throw new Error(`Unhandled mock SQL query: ${normalized}`);
  }

  return {
    users,
    sessions,
    products,
    stockMovements,
    auditLogs,
    reset,
    executeQuery,
    nextId: () => String(nextUserId++),
  };
});

vi.mock('../src/config/env.js', () => ({
  env: {
    NODE_ENV: 'test',
    PORT: 4000,
    CORS_ORIGIN: 'http://localhost:5173',
    DATABASE_URL: 'postgresql://mock:mock@localhost:5432/mock',
    SESSION_TTL_HOURS: 24,
    LOGIN_RATE_LIMIT_MAX: 50,
  },
}));

vi.mock('../src/config/database.js', () => ({
  pool: {
    query: (sql: string, params?: unknown[]) => mockState.executeQuery(sql, params),
    connect: async () => ({
      query: (sql: string, params?: unknown[]) => mockState.executeQuery(sql, params),
      release: () => {},
    }),
  },
  checkDatabaseHealth: async () => true,
  closePool: async () => {},
}));

import { createApp } from '../src/app.js';
import { hashPassword } from '../src/utils/password.js';

async function createAndLoginUser(
  app: ReturnType<typeof createApp>,
  params: { email: string; role: 'ADMIN' | 'WHOLESALER' | 'CUSTOMER'; fullName: string },
): Promise<{ id: string; cookie: string; csrfToken: string }> {
  const password = 'StrongPassword123!';
  const now = new Date();
  const id = mockState.nextId();
  mockState.users.push({
    id,
    email: params.email,
    password_hash: await hashPassword(password),
    full_name: params.fullName,
    role: params.role,
    is_active: true,
    created_at: now,
    updated_at: now,
  });

  const res = await request(app).post('/api/auth/login').send({ email: params.email, password });
  const setCookie = res.headers['set-cookie'] as unknown as string[];
  const cookie = (setCookie?.[0] ?? '').split(';')[0] ?? '';
  return { id, cookie, csrfToken: res.body.csrfToken as string };
}

describe('Products and Inventory Integration Tests', () => {
  beforeEach(() => {
    mockState.reset();
  });

  it('allows wholesalers to create products, rejects invalid/restricted fields, and prevents duplicate active SKUs', async () => {
    const app = createApp();
    const ws = await createAndLoginUser(app, {
      email: 'ws1@example.com',
      role: 'WHOLESALER',
      fullName: 'Wholesaler One',
    });
    const customer = await createAndLoginUser(app, {
      email: 'cust1@example.com',
      role: 'CUSTOMER',
      fullName: 'Customer One',
    });

    // Customer cannot create products
    const custAttempt = await request(app)
      .post('/api/products')
      .set('Cookie', customer.cookie)
      .set('X-CSRF-Token', customer.csrfToken)
      .send({
        sku: 'SKU-1',
        name: 'Widget',
        price: '10.00',
        initialStock: 5,
      });
    expect(custAttempt.status).toBe(403);

    // Rejects client-supplied wholesalerId
    const clientWholesalerId = await request(app)
      .post('/api/products')
      .set('Cookie', ws.cookie)
      .set('X-CSRF-Token', ws.csrfToken)
      .send({
        wholesalerId: '999',
        sku: 'SKU-1',
        name: 'Widget',
        price: '10.00',
        initialStock: 5,
      });
    expect(clientWholesalerId.status).toBe(400);

    // Rejects invalid precision or negative stock
    const badPrice = await request(app)
      .post('/api/products')
      .set('Cookie', ws.cookie)
      .set('X-CSRF-Token', ws.csrfToken)
      .send({
        sku: 'SKU-1',
        name: 'Widget',
        price: '10.999',
        initialStock: 5,
      });
    expect(badPrice.status).toBe(400);

    // Valid creation
    const created = await request(app)
      .post('/api/products')
      .set('Cookie', ws.cookie)
      .set('X-CSRF-Token', ws.csrfToken)
      .send({
        sku: 'WDG-01',
        name: 'Steel Widget',
        description: 'Heavy duty widget',
        price: '19.99',
        initialStock: 25,
      });
    expect(created.status).toBe(201);
    expect(created.body.product).toMatchObject({
      wholesalerId: ws.id,
      sku: 'WDG-01',
      price: '19.99',
      stockQuantity: 25,
    });
    expect(mockState.stockMovements).toHaveLength(1);
    expect(mockState.stockMovements[0]?.movement_type).toBe('INITIAL');

    // Duplicate SKU for same wholesaler
    const dup = await request(app)
      .post('/api/products')
      .set('Cookie', ws.cookie)
      .set('X-CSRF-Token', ws.csrfToken)
      .send({
        sku: 'WDG-01',
        name: 'Duplicate Widget',
        price: '15.00',
        initialStock: 10,
      });
    expect(dup.status).toBe(409);
  });

  it('enforces cross-wholesaler ownership on updates, stock adjustments, movements, and soft deletion', async () => {
    const app = createApp();
    const ws1 = await createAndLoginUser(app, {
      email: 'ws1@example.com',
      role: 'WHOLESALER',
      fullName: 'Wholesaler One',
    });
    const ws2 = await createAndLoginUser(app, {
      email: 'ws2@example.com',
      role: 'WHOLESALER',
      fullName: 'Wholesaler Two',
    });
    const admin = await createAndLoginUser(app, {
      email: 'admin@example.com',
      role: 'ADMIN',
      fullName: 'Admin User',
    });

    const created = await request(app)
      .post('/api/products')
      .set('Cookie', ws1.cookie)
      .set('X-CSRF-Token', ws1.csrfToken)
      .send({
        sku: 'BOLT-10',
        name: 'Hex Bolt',
        price: '12.5',
        initialStock: 10,
      });
    const productId = created.body.product.id as string;
    expect(created.body.product.price).toBe('12.50');

    // Reject stockQuantity in general PATCH
    const stockInPatch = await request(app)
      .patch(`/api/products/${productId}`)
      .set('Cookie', ws1.cookie)
      .set('X-CSRF-Token', ws1.csrfToken)
      .send({ stockQuantity: 999 });
    expect(stockInPatch.status).toBe(400);

    // Cross-wholesaler PATCH -> 403
    const crossUpdate = await request(app)
      .patch(`/api/products/${productId}`)
      .set('Cookie', ws2.cookie)
      .set('X-CSRF-Token', ws2.csrfToken)
      .send({ name: 'Hijacked Bolt' });
    expect(crossUpdate.status).toBe(403);

    // Cross-wholesaler stock adjustment -> 403
    const crossAdjust = await request(app)
      .post(`/api/products/${productId}/stock-adjustments`)
      .set('Cookie', ws2.cookie)
      .set('X-CSRF-Token', ws2.csrfToken)
      .send({ quantityDelta: 5, reason: 'Unauthorized restock' });
    expect(crossAdjust.status).toBe(403);

    // Cross-wholesaler delete -> 403
    const crossDelete = await request(app)
      .delete(`/api/products/${productId}`)
      .set('Cookie', ws2.cookie)
      .set('X-CSRF-Token', ws2.csrfToken);
    expect(crossDelete.status).toBe(403);

    // Cross-wholesaler movement history -> 403, Admin -> 200
    const crossMovements = await request(app)
      .get(`/api/products/${productId}/stock-movements`)
      .set('Cookie', ws2.cookie);
    expect(crossMovements.status).toBe(403);

    const adminMovements = await request(app)
      .get(`/api/products/${productId}/stock-movements`)
      .set('Cookie', admin.cookie);
    expect(adminMovements.status).toBe(200);
  });

  it('handles stock adjustments, rejects negative stock, and soft-deletes products', async () => {
    const app = createApp();
    const ws = await createAndLoginUser(app, {
      email: 'ws1@example.com',
      role: 'WHOLESALER',
      fullName: 'Wholesaler One',
    });
    const customer = await createAndLoginUser(app, {
      email: 'cust@example.com',
      role: 'CUSTOMER',
      fullName: 'Customer One',
    });

    const created = await request(app)
      .post('/api/products')
      .set('Cookie', ws.cookie)
      .set('X-CSRF-Token', ws.csrfToken)
      .send({
        sku: 'NUT-01',
        name: 'Lock Nut',
        price: '5.00',
        initialStock: 10,
      });
    const productId = created.body.product.id as string;

    // Negative stock rejection
    const overDeduct = await request(app)
      .post(`/api/products/${productId}/stock-adjustments`)
      .set('Cookie', ws.cookie)
      .set('X-CSRF-Token', ws.csrfToken)
      .send({ quantityDelta: -11, reason: 'Damaged inventory' });
    expect(overDeduct.status).toBe(409);

    // Valid stock adjustment
    const restock = await request(app)
      .post(`/api/products/${productId}/stock-adjustments`)
      .set('Cookie', ws.cookie)
      .set('X-CSRF-Token', ws.csrfToken)
      .send({ quantityDelta: 15, reason: 'Shipment received' });
    expect(restock.status).toBe(200);
    expect(restock.body.product.stockQuantity).toBe(25);
    expect(restock.body.movement).toMatchObject({
      movementType: 'ADJUSTMENT',
      quantityDelta: 15,
      balanceAfter: 25,
    });

    // Customer browses active products with pagination
    const listBeforeDelete = await request(app)
      .get('/api/products?page=1&limit=10&search=Lock')
      .set('Cookie', customer.cookie);
    expect(listBeforeDelete.status).toBe(200);
    expect(listBeforeDelete.body.total).toBe(1);

    // Soft delete product
    const del = await request(app)
      .delete(`/api/products/${productId}`)
      .set('Cookie', ws.cookie)
      .set('X-CSRF-Token', ws.csrfToken);
    expect(del.status).toBe(204);

    // Soft-deleted product is excluded from browse & detail & stock adjustments
    const listAfterDelete = await request(app)
      .get('/api/products')
      .set('Cookie', customer.cookie);
    expect(listAfterDelete.status).toBe(200);
    expect(listAfterDelete.body.total).toBe(0);

    const getDeleted = await request(app)
      .get(`/api/products/${productId}`)
      .set('Cookie', customer.cookie);
    expect(getDeleted.status).toBe(404);

    const adjustDeleted = await request(app)
      .post(`/api/products/${productId}/stock-adjustments`)
      .set('Cookie', ws.cookie)
      .set('X-CSRF-Token', ws.csrfToken)
      .send({ quantityDelta: 5, reason: 'After delete' });
    expect(adjustDeleted.status).toBe(404);
  });
});
