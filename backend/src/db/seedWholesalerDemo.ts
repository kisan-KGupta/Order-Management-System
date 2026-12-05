import '../config/loadEnv.js';
import { pool } from '../config/database.js';
import { createProduct, adjustStock } from '../services/productService.js';
import { placeOrder, updateOrderStatus, cancelOrder } from '../services/orderService.js';
import { findUserByEmailForAuth, createUser } from '../repositories/userRepository.js';
import { hashPassword } from '../utils/password.js';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run demo seed in production.');
  process.exit(1);
}

const DEMO_PRODUCTS = [
  { sku: 'RM-KB-01', name: 'Wireless Office Keyboard', category: 'Accessories', imageKey: 'keyboard', price: '1650.00', initialStock: 42, description: 'Compact 2.4GHz wireless keyboard with scissor switches.' },
  { sku: 'RM-MS-01', name: 'Ergonomic Wireless Mouse', category: 'Accessories', imageKey: 'mouse', price: '950.00', initialStock: 68, description: 'Contoured optical mouse with silent clicks and USB receiver.' },
  { sku: 'RM-CB-01', name: 'Braided HDMI 2.1 Cable (2m)', category: 'Accessories', imageKey: 'cable', price: '720.00', initialStock: 95, description: 'High-speed 4K/8K braided HDMI interconnect cable.' },
  { sku: 'RM-MK-01', name: 'Aluminum Mechanical Keyboard', category: 'Accessories', imageKey: 'mechanical-keyboard', price: '4200.00', initialStock: 8, description: 'Tactile mechanical keyboard with brushed aluminum top frame.' },
  { sku: 'RM-MN-01', name: '27-inch IPS Studio Monitor', category: 'Displays', imageKey: 'monitor', price: '34500.00', initialStock: 14, description: 'QHD IPS display with ultra-thin bezels and height-adjustable stand.' },
  { sku: 'RM-HB-01', name: 'USB-C 7-in-1 Multiport Hub', category: 'Accessories', imageKey: 'hub', price: '2850.00', initialStock: 26, description: 'Aluminum USB-C hub with 4K HDMI, SD/TF reader, and 100W PD.' },
  { sku: 'RM-WC-01', name: 'Full HD Clip-On Webcam', category: 'Office', imageKey: 'webcam', price: '3100.00', initialStock: 6, description: '1080p conference webcam with dual noise-reducing microphones.' },
  { sku: 'RM-RT-01', name: 'Dual-Band Wi-Fi 6 Router', category: 'Networking', imageKey: 'router', price: '6800.00', initialStock: 19, description: 'AX3000 four-antenna wireless router for office deployments.' },
  { sku: 'RM-LS-01', name: 'Ventilated Aluminum Laptop Stand', category: 'Accessories', imageKey: 'stand', price: '1850.00', initialStock: 34, description: 'Ergonomic elevated laptop riser with silicone grip pads.' },
  { sku: 'RM-SD-01', name: '1TB Portable NVMe SSD', category: 'Storage', imageKey: 'ssd', price: '11900.00', initialStock: 21, description: 'Pocket-sized USB 3.2 Gen 2 solid-state drive in anodized chassis.' },
  { sku: 'RM-LB-01', name: '15.6-inch Commuter Laptop Pack', category: 'Accessories', imageKey: 'bag', price: '2950.00', initialStock: 5, description: 'Water-resistant charcoal backpack with padded laptop compartment.' },
  { sku: 'RM-FD-01', name: '128GB Metal USB-C Flash Drive', category: 'Storage', imageKey: 'flash-drive', price: '1450.00', initialStock: 55, description: 'Dual-connector USB-A and USB-C metal flash storage.' },
  { sku: 'RM-NB-01', name: '14-inch Business Ultrabook', category: 'Computers', imageKey: 'laptop', price: '98500.00', initialStock: 4, description: 'Lightweight aluminum notebook for enterprise and office teams.' },
  { sku: 'RM-HP-01', name: 'Wireless Over-Ear Headphones', category: 'Audio', imageKey: 'headphones', price: '5400.00', initialStock: 17, description: 'Closed-back wireless headphones with 35-hour battery life.' },
  { sku: 'RM-SP-01', name: 'Compact Desktop Monitor Speaker', category: 'Audio', imageKey: 'speaker', price: '3600.00', initialStock: 0, description: 'Balanced stereo desk speaker with USB-C and AUX input.' },
  { sku: 'RM-PR-01', name: 'Mono Duplex Laser Printer', category: 'Office', imageKey: 'printer', price: '22900.00', initialStock: 0, description: 'Fast monochrome office laser printer with automatic duplexing.' },
];

const DEMO_BUYERS = [
  { email: 'demo.buyer1@dev.local', fullName: 'Aarav Adhikari' },
  { email: 'demo.buyer2@dev.local', fullName: 'Sita Gurung' },
  { email: 'demo.buyer3@dev.local', fullName: 'Bikash Thapa' },
  { email: 'demo.buyer4@dev.local', fullName: 'Nisha Shrestha' },
  { email: 'demo.buyer5@dev.local', fullName: 'Prakash Karki' },
  { email: 'demo.buyer6@dev.local', fullName: 'Anjali Tamang' },
  { email: 'demo.buyer7@dev.local', fullName: 'Rohan Maharjan' },
  { email: 'demo.buyer8@dev.local', fullName: 'Pooja Basnet' },
];

const ORDER_BLUEPRINTS: Array<{
  buyerIdx: number;
  items: Array<{ sku: string; qty: number }>;
  targetStatus: 'PENDING' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
  daysAgo: number;
}> = [
  { buyerIdx: 0, items: [{ sku: 'RM-KB-01', qty: 2 }, { sku: 'RM-MS-01', qty: 2 }], targetStatus: 'DELIVERED', daysAgo: 6 },
  { buyerIdx: 1, items: [{ sku: 'RM-MN-01', qty: 1 }], targetStatus: 'DELIVERED', daysAgo: 6 },
  { buyerIdx: 2, items: [{ sku: 'RM-HB-01', qty: 3 }], targetStatus: 'DELIVERED', daysAgo: 5 },
  { buyerIdx: 3, items: [{ sku: 'RM-SD-01', qty: 1 }, { sku: 'RM-CB-01', qty: 4 }], targetStatus: 'DELIVERED', daysAgo: 5 },
  { buyerIdx: 4, items: [{ sku: 'RM-RT-01', qty: 2 }], targetStatus: 'CANCELLED', daysAgo: 5 },
  { buyerIdx: 5, items: [{ sku: 'RM-HP-01', qty: 2 }], targetStatus: 'DELIVERED', daysAgo: 4 },
  { buyerIdx: 6, items: [{ sku: 'RM-LS-01', qty: 3 }, { sku: 'RM-FD-01', qty: 5 }], targetStatus: 'DELIVERED', daysAgo: 4 },
  { buyerIdx: 7, items: [{ sku: 'RM-MK-01', qty: 1 }], targetStatus: 'SHIPPED', daysAgo: 4 },
  { buyerIdx: 0, items: [{ sku: 'RM-WC-01', qty: 1 }, { sku: 'RM-CB-01', qty: 2 }], targetStatus: 'DELIVERED', daysAgo: 3 },
  { buyerIdx: 1, items: [{ sku: 'RM-NB-01', qty: 1 }], targetStatus: 'SHIPPED', daysAgo: 3 },
  { buyerIdx: 2, items: [{ sku: 'RM-KB-01', qty: 4 }], targetStatus: 'CONFIRMED', daysAgo: 3 },
  { buyerIdx: 3, items: [{ sku: 'RM-MS-01', qty: 3 }], targetStatus: 'DELIVERED', daysAgo: 2 },
  { buyerIdx: 4, items: [{ sku: 'RM-SD-01', qty: 2 }], targetStatus: 'SHIPPED', daysAgo: 2 },
  { buyerIdx: 5, items: [{ sku: 'RM-HB-01', qty: 2 }, { sku: 'RM-LS-01', qty: 1 }], targetStatus: 'CONFIRMED', daysAgo: 2 },
  { buyerIdx: 6, items: [{ sku: 'RM-RT-01', qty: 1 }], targetStatus: 'CANCELLED', daysAgo: 2 },
  { buyerIdx: 7, items: [{ sku: 'RM-FD-01', qty: 4 }], targetStatus: 'DELIVERED', daysAgo: 1 },
  { buyerIdx: 0, items: [{ sku: 'RM-HP-01', qty: 1 }, { sku: 'RM-MS-01', qty: 2 }], targetStatus: 'CONFIRMED', daysAgo: 1 },
  { buyerIdx: 1, items: [{ sku: 'RM-LB-01', qty: 1 }], targetStatus: 'PENDING', daysAgo: 1 },
  { buyerIdx: 2, items: [{ sku: 'RM-MN-01', qty: 1 }, { sku: 'RM-CB-01', qty: 2 }], targetStatus: 'PENDING', daysAgo: 1 },
  { buyerIdx: 3, items: [{ sku: 'RM-KB-01', qty: 2 }], targetStatus: 'PENDING', daysAgo: 0 },
  { buyerIdx: 4, items: [{ sku: 'RM-HB-01', qty: 1 }], targetStatus: 'PENDING', daysAgo: 0 },
  { buyerIdx: 5, items: [{ sku: 'RM-FD-01', qty: 3 }], targetStatus: 'CONFIRMED', daysAgo: 0 },
];

async function run() {
  const emailArg = process.argv.find((a) => a.startsWith('--email='))?.split('=')[1];
  const targetEmail = (emailArg ?? 'whole@saler.com').trim().toLowerCase();
  const seedPassword = process.env.DEV_SEED_PASSWORD;
  if (!seedPassword || seedPassword.length < 12) {
    throw new Error('DEV_SEED_PASSWORD (>= 12 chars) must be set in .env to run dev demo seed');
  }

  const wholesaler = await findUserByEmailForAuth(targetEmail);
  if (!wholesaler || wholesaler.role !== 'WHOLESALER') {
    throw new Error(`Target wholesaler account not found or not a WHOLESALER: ${targetEmail}`);
  }

  // 1. Ensure demo products exist (idempotent by SKU)
  const productBySku = new Map<string, string>();
  let createdProducts = 0;
  for (const item of DEMO_PRODUCTS) {
    const existing = await pool.query<{ id: string }>(
      `SELECT id FROM products WHERE wholesaler_id = $1 AND sku = $2 AND deleted_at IS NULL`,
      [wholesaler.id, item.sku],
    );
    if (existing.rows[0]) {
      productBySku.set(item.sku, existing.rows[0].id);
      continue;
    }

    const created = await createProduct(wholesaler.id, {
      sku: item.sku,
      name: item.name,
      description: item.description,
      category: item.category as 'General',
      price: item.price,
      initialStock: item.initialStock,
    });
    await pool.query(`UPDATE products SET image_key = $2 WHERE id = $1`, [created.id, item.imageKey]);
    if (item.initialStock > 0 && item.initialStock <= 10) {
      await adjustStock(wholesaler.id, created.id, {
        quantityDelta: 2,
        reason: 'Restock count verification',
      });
    }
    productBySku.set(item.sku, created.id);
    createdProducts++;
  }

  // 2. Ensure demo buyers exist (idempotent by email)
  const buyerIds: string[] = [];
  const buyerHash = await hashPassword(seedPassword);
  for (const b of DEMO_BUYERS) {
    const existing = await findUserByEmailForAuth(b.email);
    if (existing) {
      buyerIds.push(existing.id);
    } else {
      const created = await createUser({
        email: b.email,
        fullName: b.fullName,
        role: 'CUSTOMER',
        passwordHash: buyerHash,
      });
      buyerIds.push(created.id);
    }
  }

  // 3. Create demo orders idempotently using idempotency_key + service layer
  let createdOrders = 0;
  for (const [idx, bp] of ORDER_BLUEPRINTS.entries()) {
    const buyerId = buyerIds[bp.buyerIdx]!;
    const idemKey = `demo-ws-${wholesaler.id}-ord-${idx + 1}`;
    const existingOrder = await pool.query<{ id: string }>(
      `SELECT id FROM orders WHERE customer_id = $1 AND idempotency_key = $2`,
      [buyerId, idemKey],
    );
    if (existingOrder.rows[0]) continue;

    const items = bp.items.map((it) => ({
      productId: productBySku.get(it.sku)!,
      quantity: it.qty,
    }));

    const { order } = await placeOrder(buyerId, { items }, idemKey);
    createdOrders++;

    if (bp.targetStatus === 'CANCELLED') {
      await cancelOrder(
        { id: wholesaler.id, role: 'WHOLESALER', email: wholesaler.email, fullName: wholesaler.fullName, isActive: true },
        order.id,
        'Demo order cancelled by supplier',
      );
    } else if (bp.targetStatus !== 'PENDING') {
      await updateOrderStatus(wholesaler.id, order.id, { status: 'CONFIRMED', note: 'Order confirmed' });
      if (bp.targetStatus === 'SHIPPED' || bp.targetStatus === 'DELIVERED') {
        await updateOrderStatus(wholesaler.id, order.id, { status: 'SHIPPED', note: 'Dispatched from warehouse' });
      }
      if (bp.targetStatus === 'DELIVERED') {
        await updateOrderStatus(wholesaler.id, order.id, { status: 'DELIVERED', note: 'Delivered to customer' });
      }
    }

    if (bp.daysAgo > 0) {
      await pool.query(
        `UPDATE orders SET created_at = created_at - $2::int * interval '1 day', updated_at = updated_at - $2::int * interval '1 day' WHERE id = $1`,
        [order.id, bp.daysAgo],
      );
      await pool.query(
        `UPDATE order_status_history SET created_at = created_at - $2::int * interval '1 day' WHERE order_id = $1`,
        [order.id, bp.daysAgo],
      );
      await pool.query(
        `UPDATE stock_movements SET created_at = created_at - $2::int * interval '1 day' WHERE order_id = $1`,
        [order.id, bp.daysAgo],
      );
    }
  }

  console.log(
    JSON.stringify({
      wholesaler: { id: wholesaler.id, email: wholesaler.email, fullName: wholesaler.fullName },
      createdProducts,
      createdOrders,
      totalDemoBuyers: buyerIds.length,
    }),
  );
}

run()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
