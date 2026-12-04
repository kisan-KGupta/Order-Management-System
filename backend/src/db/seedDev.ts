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

interface DemoWholesalerSeed {
  email: string;
  fullName: string;
  products: Array<{
    sku: string;
    name: string;
    description: string;
    price: string;
    stock: number;
  }>;
}

const DEMO_WHOLESALERS: DemoWholesalerSeed[] = [
  {
    email: 'ramesh.electronics@dev.local',
    fullName: 'Ramesh Electronics',
    products: [
      {
        sku: 'KB-001',
        name: 'Wireless Keyboard',
        description: 'Compact 2.4GHz wireless office keyboard',
        price: '1450.00',
        stock: 45,
      },
      {
        sku: 'MS-001',
        name: 'Wireless Mouse',
        description: 'Ergonomic optical wireless mouse',
        price: '850.00',
        stock: 80,
      },
      {
        sku: 'CB-001',
        name: 'HDMI Cable',
        description: '2m high-speed braided HDMI cable',
        price: '650.00',
        stock: 100,
      },
      {
        sku: 'MK-001',
        name: 'Mechanical Keyboard',
        description: 'Tactile mechanical keyboard with aluminum top plate',
        price: '3500.00',
        stock: 20,
      },
    ],
  },
  {
    email: 'everest.it@dev.local',
    fullName: 'Everest IT Supplies',
    products: [
      {
        sku: 'MN-001',
        name: 'LED Monitor',
        description: '24-inch Full HD IPS office LED monitor',
        price: '16500.00',
        stock: 12,
      },
      {
        sku: 'HB-001',
        name: 'USB-C Hub',
        description: '6-in-1 USB-C multiport hub with HDMI and USB 3.0',
        price: '2250.00',
        stock: 35,
      },
      {
        sku: 'WC-001',
        name: 'Webcam',
        description: '1080p HD autofocus USB webcam with dual mic',
        price: '3200.00',
        stock: 18,
      },
      {
        sku: 'RT-001',
        name: 'Wi-Fi Router',
        description: 'Dual-band AC1200 wireless router',
        price: '2800.00',
        stock: 25,
      },
    ],
  },
  {
    email: 'lumbini.traders@dev.local',
    fullName: 'Lumbini Computer Traders',
    products: [
      {
        sku: 'LS-001',
        name: 'Laptop Stand',
        description: 'Adjustable ventilated aluminum laptop stand',
        price: '1800.00',
        stock: 24,
      },
      {
        sku: 'SSD-001',
        name: 'External SSD',
        description: '500GB USB 3.2 portable solid-state drive',
        price: '6500.00',
        stock: 5,
      },
      {
        sku: 'LB-001',
        name: 'Laptop Bag',
        description: 'Water-resistant 15.6-inch padded laptop backpack',
        price: '1250.00',
        stock: 40,
      },
      {
        sku: 'USB-001',
        name: 'USB Flash Drive',
        description: '64GB USB 3.0 metal flash drive',
        price: '950.00',
        stock: 60,
      },
    ],
  },
];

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

    await client.query(
      `INSERT INTO users (email, password_hash, full_name, role, is_active)
       VALUES ('customer1@dev.local', $1, 'Jane Customer', 'CUSTOMER', TRUE)
       ON CONFLICT (email) DO NOTHING`,
      [passwordHash],
    );

    let createdProducts = 0;

    for (const wholesaler of DEMO_WHOLESALERS) {
      const existingWs = await client.query<{ id: string }>(
        'SELECT id FROM users WHERE email = $1',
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
        const existingProduct = await client.query<{ id: string }>(
          `SELECT id FROM products
           WHERE wholesaler_id = $1 AND sku = $2 AND deleted_at IS NULL`,
          [wholesalerId, item.sku],
        );

        // Preserve existing products and manually adjusted stock on repeated runs.
        if (existingProduct.rows.length > 0) {
          continue;
        }

        const prodRes = await client.query<{ id: string }>(
          `INSERT INTO products (wholesaler_id, sku, name, description, price, stock_quantity)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [wholesalerId, item.sku, item.name, item.description, item.price, item.stock],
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
