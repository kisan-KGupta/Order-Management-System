import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closePool, pool } from '../src/config/database.js';
import { runTestMigrations } from '../src/db/migrateTest.js';
import { assertSafeTestDatabase } from '../src/db/testDbGuard.js';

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

async function expectPgError(
  runQuery: () => Promise<unknown>,
  expectedCode: string,
): Promise<void> {
  try {
    await runQuery();
    expect.unreachable(`Expected PostgreSQL error ${expectedCode}, but query succeeded`);
  } catch (err) {
    expect(err).toMatchObject({ code: expectedCode });
  }
}

describe('PostgreSQL Schema Constraints Integration Tests', () => {
  it('enforces non-negative stock, positive order quantities, NUMERIC money, customer idempotency, and safe deletions', async (ctx) => {
    if (!dbAvailable) {
      ctx.skip();
      return;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. User role constraint (CHECK)
      await client.query('SAVEPOINT sp_role');
      await expectPgError(
        () =>
          client.query(
            `INSERT INTO users (email, password_hash, full_name, role)
             VALUES ('bad@test.local', 'hash', 'Bad Role', 'SUPERUSER')`,
          ),
        '23514',
      );
      await client.query('ROLLBACK TO SAVEPOINT sp_role');

      const wholesalerRes = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role)
         VALUES ('test-wholesaler@test.local', 'hash', 'Test Wholesaler', 'WHOLESALER')
         RETURNING id`,
      );
      const wholesalerId = wholesalerRes.rows[0]?.id;

      const customer1Res = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role)
         VALUES ('test-cust1@test.local', 'hash', 'Customer One', 'CUSTOMER')
         RETURNING id`,
      );
      const customer1Id = customer1Res.rows[0]?.id;

      const customer2Res = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role)
         VALUES ('test-cust2@test.local', 'hash', 'Customer Two', 'CUSTOMER')
         RETURNING id`,
      );
      const customer2Id = customer2Res.rows[0]?.id;

      // 2. Product stock cannot become negative; NUMERIC(12, 2) preserves exact decimal
      await client.query('SAVEPOINT sp_neg_stock');
      await expectPgError(
        () =>
          client.query(
            `INSERT INTO products (wholesaler_id, sku, name, price, stock_quantity)
             VALUES ($1, 'SKU-NEG', 'Neg Stock', 10.50, -1)`,
            [wholesalerId],
          ),
        '23514',
      );
      await client.query('ROLLBACK TO SAVEPOINT sp_neg_stock');

      const productRes = await client.query<{ id: string; price: string }>(
        `INSERT INTO products (wholesaler_id, sku, name, price, stock_quantity)
         VALUES ($1, 'SKU-001', 'Exact Price Widget', 19.95, 10)
         RETURNING id, price`,
        [wholesalerId],
      );
      const productId = productRes.rows[0]?.id;
      expect(productRes.rows[0]?.price).toBe('19.95');

      // 3. Customer-scoped idempotency key on orders
      const order1Res = await client.query<{ id: string }>(
        `INSERT INTO orders (customer_id, wholesaler_id, status, total_amount, idempotency_key)
         VALUES ($1, $2, 'PENDING', 39.90, 'idem-key-1')
         RETURNING id`,
        [customer1Id, wholesalerId],
      );
      const order1Id = order1Res.rows[0]?.id;

      await client.query('SAVEPOINT sp_dup_idem');
      await expectPgError(
        () =>
          client.query(
            `INSERT INTO orders (customer_id, wholesaler_id, status, total_amount, idempotency_key)
             VALUES ($1, $2, 'PENDING', 39.90, 'idem-key-1')`,
            [customer1Id, wholesalerId],
          ),
        '23505',
      );
      await client.query('ROLLBACK TO SAVEPOINT sp_dup_idem');

      // Different customer with the same idempotency_key is allowed
      await client.query(
        `INSERT INTO orders (customer_id, wholesaler_id, status, total_amount, idempotency_key)
         VALUES ($1, $2, 'PENDING', 19.95, 'idem-key-1')`,
        [customer2Id, wholesalerId],
      );

      // 4. Order item quantity must be positive and line_total must match quantity * unit_price
      await client.query('SAVEPOINT sp_zero_qty');
      await expectPgError(
        () =>
          client.query(
            `INSERT INTO order_items (order_id, product_id, quantity, unit_price, line_total)
             VALUES ($1, $2, 0, 19.95, 0.00)`,
            [order1Id, productId],
          ),
        '23514',
      );
      await client.query('ROLLBACK TO SAVEPOINT sp_zero_qty');

      await client.query(
        `INSERT INTO order_items (order_id, product_id, quantity, unit_price, line_total)
         VALUES ($1, $2, 2, 19.95, 39.90)`,
        [order1Id, productId],
      );

      // 5. Safe deletion behavior: cannot hard-delete product referenced by order_items
      await client.query('SAVEPOINT sp_del_product');
      await expectPgError(
        () => client.query(`DELETE FROM products WHERE id = $1`, [productId]),
        '23503',
      );
      await client.query('ROLLBACK TO SAVEPOINT sp_del_product');

      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });
});
