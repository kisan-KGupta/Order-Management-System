import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closePool, pool } from '../src/config/database.js';
import { runTestMigrations } from '../src/db/migrateTest.js';
import { assertSafeTestDatabase } from '../src/db/testDbGuard.js';
import { hashPassword } from '../src/utils/password.js';

let dbAvailable = false;

beforeAll(async () => {
  try {
    await runTestMigrations();
    await assertSafeTestDatabase(pool);
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  }
});

afterAll(async () => {
  await closePool();
});

async function resetTestTables(): Promise<void> {
  await assertSafeTestDatabase(pool);
  await pool.query('DELETE FROM audit_logs');
  await pool.query('DELETE FROM order_status_history');
  await pool.query('DELETE FROM stock_movements');
  await pool.query('DELETE FROM order_items');
  await pool.query('DELETE FROM orders');
  await pool.query('DELETE FROM products');
  await pool.query('DELETE FROM sessions');
  await pool.query('DELETE FROM users');
}

async function createAndLoginUser(
  app: ReturnType<typeof createApp>,
  params: { email: string; role: 'ADMIN' | 'WHOLESALER' | 'CUSTOMER'; fullName: string },
): Promise<{ id: string; cookie: string; csrfToken: string }> {
  const password = 'StrongPassword123!';
  const passwordHash = await hashPassword(password);
  const inserted = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, role, is_active)
     VALUES ($1, $2, $3, $4, TRUE)
     RETURNING id`,
    [params.email.toLowerCase(), passwordHash, params.fullName, params.role],
  );
  const id = inserted.rows[0]!.id;

  const loginRes = await request(app).post('/api/auth/login').send({
    email: params.email,
    password,
  });
  const setCookie = loginRes.headers['set-cookie'] as unknown as string[];
  const cookie = (setCookie?.[0] ?? '').split(';')[0] ?? '';
  return { id, cookie, csrfToken: loginRes.body.csrfToken as string };
}

async function createProductForWholesaler(
  app: ReturnType<typeof createApp>,
  ws: { cookie: string; csrfToken: string },
  params: { sku: string; name: string; price: string; initialStock: number },
): Promise<string> {
  const res = await request(app)
    .post('/api/products')
    .set('Cookie', ws.cookie)
    .set('X-CSRF-Token', ws.csrfToken)
    .send(params);
  expect(res.status).toBe(201);
  return res.body.product.id as string;
}

describe('Orders, Transactions, and Concurrency Integration Tests (Real PostgreSQL)', () => {
  beforeEach(async () => {
    if (dbAvailable) {
      await resetTestTables();
    }
  });

  it('prevents overselling under simultaneous requests for limited stock', async (ctx) => {
    if (!dbAvailable) {
      ctx.skip();
      return;
    }

    const app = createApp();
    const ws = await createAndLoginUser(app, {
      email: 'ws-race@test.local',
      role: 'WHOLESALER',
      fullName: 'Race Wholesaler',
    });
    const productId = await createProductForWholesaler(app, ws, {
      sku: 'RACE-01',
      name: 'Limited Widget',
      price: '25.00',
      initialStock: 5,
    });

    const customers = await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        createAndLoginUser(app, {
          email: `cust-race-${i}@test.local`,
          role: 'CUSTOMER',
          fullName: `Customer ${i}`,
        }),
      ),
    );

    const results = await Promise.all(
      customers.map((c, idx) =>
        request(app)
          .post('/api/orders')
          .set('Cookie', c.cookie)
          .set('X-CSRF-Token', c.csrfToken)
          .set('Idempotency-Key', `race-key-${idx}`)
          .send({ items: [{ productId, quantity: 2 }] }),
      ),
    );

    const successes = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);

    expect(successes).toHaveLength(2);
    expect(conflicts).toHaveLength(3);

    const productRes = await pool.query<{ stock_quantity: number }>(
      'SELECT stock_quantity FROM products WHERE id = $1',
      [productId],
    );
    expect(productRes.rows[0]?.stock_quantity).toBe(1);
  });

  it('serializes competing order placement and stock adjustment without negative stock', async (ctx) => {
    if (!dbAvailable) {
      ctx.skip();
      return;
    }

    const app = createApp();
    const ws = await createAndLoginUser(app, {
      email: 'ws-comp@test.local',
      role: 'WHOLESALER',
      fullName: 'Competing Wholesaler',
    });
    const customer = await createAndLoginUser(app, {
      email: 'cust-comp@test.local',
      role: 'CUSTOMER',
      fullName: 'Competing Customer',
    });
    const productId = await createProductForWholesaler(app, ws, {
      sku: 'COMP-01',
      name: 'Contended Bolt',
      price: '10.00',
      initialStock: 5,
    });

    const [orderRes, adjustRes] = await Promise.all([
      request(app)
        .post('/api/orders')
        .set('Cookie', customer.cookie)
        .set('X-CSRF-Token', customer.csrfToken)
        .set('Idempotency-Key', 'comp-order-1')
        .send({ items: [{ productId, quantity: 3 }] }),
      request(app)
        .post(`/api/products/${productId}/stock-adjustments`)
        .set('Cookie', ws.cookie)
        .set('X-CSRF-Token', ws.csrfToken)
        .send({ quantityDelta: -3, reason: 'Shrinkage' }),
    ]);

    const statuses = [orderRes.status, adjustRes.status].sort();
    expect(statuses[1]).toBe(409);
    expect([200, 201]).toContain(statuses[0]);

    const productRes = await pool.query<{ stock_quantity: number }>(
      'SELECT stock_quantity FROM products WHERE id = $1',
      [productId],
    );
    expect(productRes.rows[0]?.stock_quantity).toBe(2);
  });

  it('enforces race-safe idempotency for duplicate orders and rejects key reuse with different payload', async (ctx) => {
    if (!dbAvailable) {
      ctx.skip();
      return;
    }

    const app = createApp();
    const ws = await createAndLoginUser(app, {
      email: 'ws-idem@test.local',
      role: 'WHOLESALER',
      fullName: 'Idem Wholesaler',
    });
    const customer = await createAndLoginUser(app, {
      email: 'cust-idem@test.local',
      role: 'CUSTOMER',
      fullName: 'Idem Customer',
    });
    const productId = await createProductForWholesaler(app, ws, {
      sku: 'IDEM-01',
      name: 'Idem Item',
      price: '15.00',
      initialStock: 10,
    });

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/orders')
        .set('Cookie', customer.cookie)
        .set('X-CSRF-Token', customer.csrfToken)
        .set('Idempotency-Key', 'same-key-123')
        .send({ items: [{ productId, quantity: 3 }] }),
      request(app)
        .post('/api/orders')
        .set('Cookie', customer.cookie)
        .set('X-CSRF-Token', customer.csrfToken)
        .set('Idempotency-Key', 'same-key-123')
        .send({
          items: [
            { productId, quantity: 1 },
            { productId, quantity: 2 },
          ],
        }),
    ]);

    expect([r1.status, r2.status].sort()).toEqual([200, 201]);
    expect(r1.body.order.id).toBe(r2.body.order.id);

    const productRes = await pool.query<{ stock_quantity: number }>(
      'SELECT stock_quantity FROM products WHERE id = $1',
      [productId],
    );
    expect(productRes.rows[0]?.stock_quantity).toBe(7);

    // Reusing key with different payload -> 409 Conflict
    const differentPayload = await request(app)
      .post('/api/orders')
      .set('Cookie', customer.cookie)
      .set('X-CSRF-Token', customer.csrfToken)
      .set('Idempotency-Key', 'same-key-123')
      .send({ items: [{ productId, quantity: 4 }] });
    expect(differentPayload.status).toBe(409);
  });

  it('rolls back failed multi-item orders with zero partial orders or stock deductions', async (ctx) => {
    if (!dbAvailable) {
      ctx.skip();
      return;
    }

    const app = createApp();
    const ws = await createAndLoginUser(app, {
      email: 'ws-atomic@test.local',
      role: 'WHOLESALER',
      fullName: 'Atomic Wholesaler',
    });
    const customer = await createAndLoginUser(app, {
      email: 'cust-atomic@test.local',
      role: 'CUSTOMER',
      fullName: 'Atomic Customer',
    });
    const p1 = await createProductForWholesaler(app, ws, {
      sku: 'ATM-1',
      name: 'Available Item',
      price: '10.00',
      initialStock: 10,
    });
    const p2 = await createProductForWholesaler(app, ws, {
      sku: 'ATM-2',
      name: 'Scarce Item',
      price: '20.00',
      initialStock: 1,
    });

    const failedOrder = await request(app)
      .post('/api/orders')
      .set('Cookie', customer.cookie)
      .set('X-CSRF-Token', customer.csrfToken)
      .send({
        items: [
          { productId: p1, quantity: 4 },
          { productId: p2, quantity: 2 },
        ],
      });
    expect(failedOrder.status).toBe(409);

    const ordersCount = await pool.query<{ count: string }>('SELECT COUNT(*) AS count FROM orders');
    expect(ordersCount.rows[0]?.count).toBe('0');

    const p1Stock = await pool.query<{ stock_quantity: number }>(
      'SELECT stock_quantity FROM products WHERE id = $1',
      [p1],
    );
    expect(p1Stock.rows[0]?.stock_quantity).toBe(10);
  });

  it('blocks price manipulation, unauthorized access, invalid transitions, and double-cancellation stock restoration', async (ctx) => {
    if (!dbAvailable) {
      ctx.skip();
      return;
    }

    const app = createApp();
    const ws1 = await createAndLoginUser(app, {
      email: 'ws1-sec@test.local',
      role: 'WHOLESALER',
      fullName: 'Wholesaler One',
    });
    const ws2 = await createAndLoginUser(app, {
      email: 'ws2-sec@test.local',
      role: 'WHOLESALER',
      fullName: 'Wholesaler Two',
    });
    const cust1 = await createAndLoginUser(app, {
      email: 'cust1-sec@test.local',
      role: 'CUSTOMER',
      fullName: 'Customer One',
    });
    const cust2 = await createAndLoginUser(app, {
      email: 'cust2-sec@test.local',
      role: 'CUSTOMER',
      fullName: 'Customer Two',
    });

    const p1 = await createProductForWholesaler(app, ws1, {
      sku: 'SEC-1',
      name: 'Precision Part',
      price: '19.99',
      initialStock: 10,
    });

    // Reject client-supplied price/totalAmount
    const priceTamper = await request(app)
      .post('/api/orders')
      .set('Cookie', cust1.cookie)
      .set('X-CSRF-Token', cust1.csrfToken)
      .send({
        items: [{ productId: p1, quantity: 2, unitPrice: '0.01' }],
      });
    expect(priceTamper.status).toBe(400);

    // Valid order -> total computed from DB (2 * 19.99 = 39.98)
    const created = await request(app)
      .post('/api/orders')
      .set('Cookie', cust1.cookie)
      .set('X-CSRF-Token', cust1.csrfToken)
      .send({ items: [{ productId: p1, quantity: 2 }] });
    expect(created.status).toBe(201);
    expect(created.body.order.totalAmount).toBe('39.98');
    const orderId = created.body.order.id as string;

    // Unauthorized access by other customer & other wholesaler
    expect((await request(app).get(`/api/orders/${orderId}`).set('Cookie', cust2.cookie)).status).toBe(
      403,
    );
    expect((await request(app).get(`/api/orders/${orderId}`).set('Cookie', ws2.cookie)).status).toBe(
      403,
    );

    // Scoped wholesaler customer details
    const ws1Customers = await request(app).get('/api/wholesaler/customers').set('Cookie', ws1.cookie);
    expect(ws1Customers.status).toBe(200);
    expect(ws1Customers.body.customers).toHaveLength(1);
    expect(ws1Customers.body.customers[0].email).toBe('cust1-sec@test.local');
    expect(ws1Customers.body.customers[0].passwordHash).toBeUndefined();

    // Invalid state transition PENDING -> SHIPPED
    const invalidTransition = await request(app)
      .patch(`/api/orders/${orderId}/status`)
      .set('Cookie', ws1.cookie)
      .set('X-CSRF-Token', ws1.csrfToken)
      .send({ status: 'SHIPPED' });
    expect(invalidTransition.status).toBe(409);

    // Valid transition PENDING -> CONFIRMED
    const confirmed = await request(app)
      .patch(`/api/orders/${orderId}/status`)
      .set('Cookie', ws1.cookie)
      .set('X-CSRF-Token', ws1.csrfToken)
      .send({ status: 'CONFIRMED', note: 'Accepted' });
    expect(confirmed.status).toBe(200);

    // Concurrent cancellation: exactly 1 succeeds, stock restored once (8 + 2 = 10)
    const [cancelA, cancelB] = await Promise.all([
      request(app)
        .post(`/api/orders/${orderId}/cancel`)
        .set('Cookie', cust1.cookie)
        .set('X-CSRF-Token', cust1.csrfToken)
        .send({ reason: 'Changed mind' }),
      request(app)
        .post(`/api/orders/${orderId}/cancel`)
        .set('Cookie', ws1.cookie)
        .set('X-CSRF-Token', ws1.csrfToken)
        .send({ reason: 'Out of window' }),
    ]);

    expect([cancelA.status, cancelB.status].sort()).toEqual([200, 409]);

    const finalStock = await pool.query<{ stock_quantity: number }>(
      'SELECT stock_quantity FROM products WHERE id = $1',
      [p1],
    );
    expect(finalStock.rows[0]?.stock_quantity).toBe(10);

    const cancelMovements = await pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM stock_movements
       WHERE order_id = $1 AND movement_type = 'ORDER_CANCELLATION'`,
      [orderId],
    );
    expect(cancelMovements.rows[0]?.count).toBe('1');
  });
});
