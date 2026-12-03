import { Algorithm, hash } from '@node-rs/argon2';
import { z } from 'zod';
import { closePool, pool } from '../config/database.js';
import { env } from '../config/env.js';

if (env.NODE_ENV === 'production') {
  console.error('Refusing to run development seed script in production.');
  process.exit(1);
}

const seedEnvSchema = z.object({
  DEV_SEED_PASSWORD: z.string().min(12, 'DEV_SEED_PASSWORD must be at least 12 characters'),
});

async function seedDevData(): Promise<void> {
  const parsed = seedEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Invalid dev seed configuration:', parsed.error.flatten().fieldErrors);
    process.exit(1);
  }

  const passwordHash = await hash(parsed.data.DEV_SEED_PASSWORD, {
    algorithm: Algorithm.Argon2id,
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const wholesalerRes = await client.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, role)
       VALUES ('wholesaler1@dev.local', $1, 'Acme Wholesale Supply', 'WHOLESALER')
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id`,
      [passwordHash],
    );
    const wholesalerId = wholesalerRes.rows[0]?.id;

    await client.query(
      `INSERT INTO users (email, password_hash, full_name, role)
       VALUES ('customer1@dev.local', $1, 'Jane Customer', 'CUSTOMER')
       ON CONFLICT (email) DO NOTHING`,
      [passwordHash],
    );

    const sampleProducts = [
      { sku: 'DEV-WDG-001', name: 'Industrial Steel Widget', price: '19.99', stock: 100 },
      { sku: 'DEV-BLT-002', name: 'Hex Bolt Pack (100x)', price: '12.50', stock: 50 },
    ];

    for (const item of sampleProducts) {
      const existingProduct = await client.query<{ id: string }>(
        `SELECT id FROM products WHERE wholesaler_id = $1 AND sku = $2 AND deleted_at IS NULL`,
        [wholesalerId, item.sku],
      );

      if (existingProduct.rows.length === 0) {
        const prodRes = await client.query<{ id: string }>(
          `INSERT INTO products (wholesaler_id, sku, name, description, price, stock_quantity)
           VALUES ($1, $2, $3, 'Development sample product', $4, $5)
           RETURNING id`,
          [wholesalerId, item.sku, item.name, item.price, item.stock],
        );

        await client.query(
          `INSERT INTO stock_movements (product_id, actor_user_id, movement_type, quantity_delta, balance_after, reason)
           VALUES ($1, $2, 'INITIAL', $3, $3, 'Development seed')`,
          [prodRes.rows[0]?.id, wholesalerId, item.stock],
        );
      }
    }

    await client.query('COMMIT');
    console.log('Development seed completed.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await closePool();
  }
}

seedDevData().catch((err) => {
  console.error('Dev seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
