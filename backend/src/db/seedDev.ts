import { DEMO_WHOLESALERS, demoMedia } from './demoCatalogue.js';
import { z } from 'zod';
import { closePool, pool } from '../config/database.js';
import { env } from '../config/env.js';
import { hashPassword } from '../utils/password.js';

if (env.NODE_ENV !== 'development') {
  console.error(
    `Refusing to run development seed script when NODE_ENV="${env.NODE_ENV}" (must be "development").`,
  );
  process.exit(1);
}

const seedEnvSchema = z.object({
  DEV_SEED_PASSWORD: z.string().min(12, 'DEV_SEED_PASSWORD must be at least 12 characters'),
});

async function seedDevData(): Promise<void> {
  const parsed = seedEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Invalid dev seed configuration:', z.flattenError(parsed.error).fieldErrors);
    process.exit(1);
  }

  const passwordHash = await hashPassword(parsed.data.DEV_SEED_PASSWORD);
  const client = await pool.connect();

  try {
    const dbCheck = await client.query<{ db_name: string }>('SELECT current_database() AS db_name');
    if (dbCheck.rows[0]?.db_name !== 'inventory_orders') {
      throw new Error(
        `Refusing to seed development data into "${dbCheck.rows[0]?.db_name ?? 'unknown'}". Expected "inventory_orders".`,
      );
    }

    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('ioms-demo-catalogue'))");

    await client.query(
      `INSERT INTO users (email, password_hash, full_name, role, is_active)
       VALUES ('customer1@dev.local', $1, 'Jane Customer', 'CUSTOMER', TRUE)
       ON CONFLICT (email) DO NOTHING`,
      [passwordHash],
    );

    let createdProducts = 0;

    for (const wholesaler of DEMO_WHOLESALERS) {
      const existingWs = await client.query<{ id: string }>(
        "SELECT id FROM users WHERE email = $1 AND role = 'WHOLESALER'",
        [wholesaler.email],
      );

      let wholesalerId = existingWs.rows[0]?.id;
      if (!wholesalerId) {
        const insertedWs = await client.query<{ id: string }>(
          `INSERT INTO users (email, password_hash, full_name, role, is_active)
           VALUES ($1, $2, $3, 'WHOLESALER', TRUE)
           RETURNING id`,
          [wholesaler.email, passwordHash, wholesaler.fullName],
        );
        wholesalerId = insertedWs.rows[0]?.id;
      }

      if (!wholesalerId) {
        throw new Error(`Failed to resolve wholesaler ID for ${wholesaler.email}`);
      }

      for (const item of wholesaler.products) {
        const media = demoMedia[item.sku.split('-')[0]!]!;
        const existingProduct = await client.query<{ id: string }>(
          `SELECT id FROM products
           WHERE wholesaler_id = $1 AND sku = $2`,
          [wholesalerId, item.sku],
        );

        // Preserve existing products and manually adjusted stock on repeated runs.
        if (existingProduct.rows.length > 0) {
          await client.query(
            'UPDATE products SET category = $2, image_key = $3 WHERE id = $1 AND image_key IS NULL AND name = $4',
            [existingProduct.rows[0]!.id, media.category, media.imageKey, item.name],
          );
          continue;
        }

        const prodRes = await client.query<{ id: string }>(
          `INSERT INTO products (wholesaler_id, sku, name, description, price, stock_quantity, category, image_key)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id`,
          [
            wholesalerId,
            item.sku,
            item.name,
            item.description,
            item.price,
            item.stock,
            media.category,
            media.imageKey,
          ],
        );

        const productId = prodRes.rows[0]?.id;
        if (item.stock > 0 && productId) {
          await client.query(
            `INSERT INTO stock_movements (product_id, actor_user_id, movement_type, quantity_delta, balance_after, reason)
             VALUES ($1, $2, 'INITIAL', $3, $3, 'Development seed')`,
            [productId, wholesalerId, item.stock],
          );
        }
        createdProducts += 1;
      }
    }

    await client.query('COMMIT');
    console.log(`Development seed completed (${createdProducts} new products inserted).`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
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
