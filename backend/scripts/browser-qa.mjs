import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import express from 'express';

process.env.NODE_ENV = 'test';
const root = fileURLToPath(new URL('../../', import.meta.url));
const { chromium } = createRequire(path.join(root, 'frontend/package.json'))('playwright');
const { createApp } = await import('../src/app.ts');
const { pool } = await import('../src/config/database.ts');
const { assertSafeTestDatabase } = await import('../src/db/testDbGuard.ts');
const { hashPassword } = await import('../src/utils/password.ts');
const { createUser } = await import('../src/repositories/userRepository.ts');
const { createProduct } = await import('../src/services/productService.ts');
const { placeOrder } = await import('../src/services/orderService.ts');
const { DEMO_WHOLESALERS, demoMedia } = await import('../src/db/demoCatalogue.ts');
const output = path.join(root, 'docs/screenshots');
const run = crypto.randomBytes(3).toString('hex');
const password = crypto.randomBytes(24).toString('hex');
const backup = crypto.randomBytes(24).toString('hex');
const email = (role) => role + '.' + run + '@example.test';
const AxeBuilder = createRequire(path.join(root, 'frontend/package.json'))(
  '@axe-core/playwright',
).default;
const accessibility = [];
const errors = new Set();
const screens = [];
let server, browser;
try {
  await assertSafeTestDatabase(pool);
  const access = (
    await pool.query(
      "SELECT current_user AS role,has_database_privilege(current_user,'inventory_orders','CONNECT') AS business",
    )
  ).rows[0];
  assert.equal(access.role, 'test_user');
  assert.equal(access.business, false);
  const hash = await hashPassword(password);
  const admin = await createUser({
    role: 'ADMIN',
    email: email('admin'),
    fullName: 'Sana Rai',
    passwordHash: hash,
  });
  const stockist = await createUser({
    role: 'WHOLESALER',
    email: email('stock'),
    fullName: 'Ramesh Electronics',
    passwordHash: hash,
  });
  const buyer = await createUser({
    role: 'CUSTOMER',
    email: email('buyer'),
    fullName: 'Mira Shrestha',
    passwordHash: hash,
  });
  let first;
  for (const [index, supplier] of DEMO_WHOLESALERS.entries()) {
    const user =
      index === 0
        ? stockist
        : await createUser({
            role: 'WHOLESALER',
            email: email('supply' + index),
            fullName: supplier.fullName,
            passwordHash: hash,
          });
    for (const item of supplier.products) {
      const p = await createProduct(user.id, { ...item, initialStock: item.stock });
      const media = demoMedia[item.sku.split('-')[0]];
      await pool.query('UPDATE products SET category=$2,image_key=$3 WHERE id=$1', [
        p.id,
        media.category,
        media.imageKey,
      ]);
      first ??= p;
    }
  }
  // Place actual orders and date the fixture records into the preceding week.
  for (const age of [6, 5, 5, 4, 4, 4, 3, 2, 2, 1, 1, 1, 1, 0]) {
    const { order } = await placeOrder(
      buyer.id,
      { items: [{ productId: first.id, quantity: 1 }] },
      null,
    );
    await pool.query(
      "UPDATE orders SET created_at=created_at-$2::int * interval '1 day',updated_at=updated_at-$2::int * interval '1 day' WHERE id=$1",
      [order.id, age],
    );
    for (const table of ['order_status_history', 'stock_movements']) {
      await pool.query(
        'UPDATE ' +
          table +
          " SET created_at=created_at-$2::int * interval '1 day' WHERE order_id=$1",
        [order.id, age],
      );
    }
  }
  const app = express();
  const api = createApp();
  app.use((req, res, next) => (req.path.startsWith('/api/') ? api(req, res, next) : next()));
  app.use(express.static(path.join(root, 'frontend/dist')));
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge' });
  await fs.mkdir(output, { recursive: true });
  const newPage = async () => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: 'Asia/Kathmandu',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !/401 \(Unauthorized\)/.test(msg.text()))
        errors.add(msg.text());
    });
    page.on('pageerror', (e) => errors.add(e.message));
    page.on('response', (res) => {
      if (res.status() >= 500) errors.add(res.status() + ' ' + new URL(res.url()).pathname);
    });
    await page.goto(origin);
    await page.locator('.auth-card h1').waitFor();
    return page;
  };
  const button = (p, name) => p.getByRole('button', { name, exact: true });
  const dialog = (p) => p.getByRole('dialog');
  async function stable(p) {
    await p.waitForLoadState('networkidle');
    await p.evaluate(() => document.fonts.ready);
  }
  async function shot(p, name) {
    await stable(p);
    await p.waitForFunction(
      () => ![...document.querySelectorAll('.kpi-value')].some((n) => n.textContent === '—'),
    );
    await p.locator('.loading-line').waitFor({ state: 'hidden' });
    if (name.endsWith('account')) await p.locator('dl[aria-busy=false]').waitFor();
    if (['admin-audit', 'wholesaler-movements'].includes(name))
      await p.locator('tbody tr').first().waitFor();
    const dismiss = p.getByRole('button', { name: 'Dismiss notification' });
    if (!(await p.locator('dialog[open]').count()) && (await dismiss.count()))
      await dismiss.first().click();
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
      await p.setViewportSize({ width, height: width < 700 ? 844 : 900 });
      const metrics = await p.evaluate(() => ({
        width: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
        font: document.fonts.check('14px Geist'),
      }));
      assert.ok(
        metrics.scroll <= metrics.width,
        name + ' overflow at ' + width + ' (' + metrics.scroll + ')',
      );
      assert.ok(metrics.font, name + ' missing Geist');
      if (width === 390 || width === 1440) {
        await p.screenshot({ path: path.join(output, name + '-' + width + '.png') });
        const result = await new AxeBuilder({ page: p })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
        for (const v of result.violations)
          accessibility.push({
            name,
            width,
            rule: v.id,
            impact: v.impact,
            element: v.nodes[0]?.target,
          });
      }
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    screens.push(name);
    console.log('Reviewed dimensions:', name);
  }
  async function login(p, address, secret = password) {
    await p.getByLabel('Email', { exact: true }).fill(address);
    await p.getByLabel('Password', { exact: true }).fill(secret);
    await button(p, 'Sign in').click();
    await p.locator('.page-heading').waitFor();
    await stable(p);
  }
  async function pageNav(p, id) {
    await p.evaluate((value) => {
      window.location.hash = value;
    }, id);
    await stable(p);
  }
  async function updatePassword(p) {
    await pageNav(p, 'account');
    await p.getByLabel('Current password', { exact: true }).fill(password);
    await p.getByLabel('New password', { exact: true }).fill(backup);
    await p.getByLabel('Confirm new password', { exact: true }).fill(backup);
    await button(p, 'Change password').click();
    await p.getByLabel('Email', { exact: true }).waitFor();
  }
  const a = await newPage();
  await shot(a, 'login');
  await button(a, 'Create an account').click();
  await shot(a, 'registration');
  await a.getByLabel('Full name', { exact: true }).fill('Tara Gurung');
  await a.getByLabel('Email', { exact: true }).fill(email('customer'));
  await a.getByLabel('Password', { exact: true }).fill(password);
  await a.getByLabel('Confirm password', { exact: true }).fill(password);
  await button(a, 'Create account').click();
  await a.getByText(/Account created/).waitFor();
  await login(a, admin.email);
  await shot(a, 'admin-overview');
  await a.setViewportSize({ width: 390, height: 844 });
  await button(a, 'Open navigation').focus();
  await a.keyboard.press('Enter');
  await dialog(a).waitFor();
  await a.keyboard.press('Escape');
  assert.equal(
    await button(a, 'Open navigation').evaluate((el) => el === document.activeElement),
    true,
  );
  await a.setViewportSize({ width: 1440, height: 900 });
  await a.getByRole('link', { name: 'Users', exact: true }).click();
  await a.goBack();
  await a.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
  await a.goForward();
  await a.getByRole('heading', { name: 'Users', exact: true }).waitFor();
  await shot(a, 'admin-users');
  await button(a, '+ Create wholesaler').click();
  await dialog(a).locator('#ws-name').fill('Valley Supply');
  await dialog(a).locator('#ws-email').fill(email('new-supplier'));
  await dialog(a).locator('input[type=password]').first().fill(password);
  if (await dialog(a).getByLabel('Confirm password', { exact: true }).count())
    await dialog(a).getByLabel('Confirm password', { exact: true }).fill(password);
  await button(dialog(a), 'Create wholesaler').click();
  await dialog(a).waitFor({ state: 'hidden' });
  await a.getByLabel('Search users by name or email').fill(email('new-supplier'));
  await button(a, 'Disable').click();
  await button(dialog(a), 'Disable Account').click();
  await button(a, 'Enable').waitFor();
  await button(a, 'Enable').click();
  await button(dialog(a), 'Enable Account').click();
  await button(a, 'Disable').waitFor();
  await a.getByLabel('Search users by name or email').fill('');
  for (const id of ['wholesalers', 'orders', 'audit', 'account']) {
    await pageNav(a, id);
    await shot(a, 'admin-' + id);
  }
  await a.getByLabel('Full name', { exact: true }).fill('Sana Rai Sharma');
  await button(a, 'Save changes').click();
  await a.getByText('Profile saved').waitFor();
  await updatePassword(a);
  await login(a, admin.email, backup);
  await button(a, 'Sign out').first().click();

  const c = await newPage();
  await login(c, email('customer'));
  await c.getByLabel('Filter by wholesaler').selectOption(stockist.id);
  await c.getByLabel('Search products by name or SKU').fill('');
  await button(c, 'Search').click();
  await shot(c, 'customer-catalogue');
  await button(c, 'Accessories').click();
  await c.getByLabel('Search products by name or SKU').fill('KB-001');
  await button(c, 'Search').click();
  await c.locator('.catalogue article').first().waitFor();
  await stable(c);
  assert.equal(await c.locator('.catalogue article').count(), 1);
  await c.locator('.photo-button').first().click();
  await shot(c, 'product-details');
  await dialog(c).getByLabel('Quantity', { exact: true }).fill('2');
  await button(dialog(c), 'Add to cart').click();
  await pageNav(c, 'cart');
  await c.locator('input[type=number]').fill('3');
  await shot(c, 'customer-cart');
  await button(c, 'Place Order').click();
  await shot(c, 'checkout');
  await button(dialog(c), 'Confirm & Place Order').click();
  await button(c, 'Track order').first().waitFor();
  await shot(c, 'customer-orders');
  await button(c, 'Track order').first().click();
  await shot(c, 'customer-tracking');
  await c.keyboard.press('Escape');
  await pageNav(c, 'account');
  await shot(c, 'customer-account');
  await updatePassword(c);
  await login(c, email('customer'), backup);
  await pageNav(c, 'account');
  await button(c, 'Sign out').last().click();

  const w = await newPage();
  await login(w, stockist.email);
  await shot(w, 'wholesaler-overview');
  await w.getByRole('link', { name: 'Products', exact: true }).click();
  await shot(w, 'wholesaler-products');
  await button(w, '+ Add product').click();
  await w.locator('#prod-sku').fill('Q-' + run);
  await w.locator('#prod-name').fill('Desk cable');
  await w.locator('#prod-price').fill('850');
  await w.locator('#prod-stock').fill('6');
  await button(dialog(w), 'Create Product').click();
  await dialog(w).waitFor({ state: 'hidden' });
  await w.getByLabel('Search inventory').fill('Q-' + run);
  await button(w, 'Manage').click();
  await button(dialog(w), 'Edit').click();
  await w.locator('#edit-name').fill('Desk cable 2 m');
  await button(dialog(w), 'Save Changes').click();
  await dialog(w).waitFor({ state: 'hidden' });
  await button(w, 'Manage').click();
  await button(dialog(w), 'Adjust stock').click();
  await w.locator('#adj-delta').fill('3');
  await w.locator('#adj-reason').fill('Delivery received');
  await button(dialog(w), 'Apply Adjustment').click();
  await dialog(w).waitFor({ state: 'hidden' });
  await w.getByLabel('Search inventory').fill('');
  await pageNav(w, 'inventory');
  await shot(w, 'wholesaler-inventory');
  await pageNav(w, 'orders');
  await shot(w, 'wholesaler-orders');
  await button(w, 'Confirm').first().click();
  await button(dialog(w), 'Update status').click();
  await button(w, 'Ship').first().waitFor();
  await button(w, 'Ship').first().click();
  await button(dialog(w), 'Update status').click();
  await button(w, 'Deliver').first().waitFor();
  await button(w, 'Deliver').first().click();
  await button(dialog(w), 'Update status').click();
  await stable(w);
  for (const id of ['customers', 'movements', 'account']) {
    await pageNav(w, id);
    await shot(w, 'wholesaler-' + id);
  }
  await updatePassword(w);
  await login(w, stockist.email, backup);
  await button(w, 'Sign out').first().click();
  console.log('WCAG findings:', JSON.stringify(accessibility));
  assert.deepEqual(accessibility, []);
  assert.deepEqual([...errors], []);
  console.log(
    'PASS: ' +
      screens.length +
      ' screens, six widths each; customer, wholesaler and admin workflows.',
  );
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool.end();
}
