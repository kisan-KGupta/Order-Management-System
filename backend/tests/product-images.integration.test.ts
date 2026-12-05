import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closePool, pool } from '../src/config/database.js';
import { runTestMigrations } from '../src/db/migrateTest.js';
import { assertSafeTestDatabase } from '../src/db/testDbGuard.js';
import { createUser } from '../src/repositories/userRepository.js';
import { getUploadsDir } from '../src/utils/imageStorage.js';
import { hashPassword } from '../src/utils/password.js';

const app = createApp();
const password = crypto.randomBytes(20).toString('hex');
const email = (prefix: string) => `${prefix}-${crypto.randomUUID()}@example.test`;
const createdFiles: string[] = [];

beforeAll(async () => {
  await runTestMigrations();
  await assertSafeTestDatabase(pool);
});

afterAll(async () => {
  await Promise.allSettled(createdFiles.map((filePath) => fs.unlink(filePath)));
  await closePool();
});

async function makePngBuffer(width = 120, height = 120): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 52, g: 52, b: 58 },
    },
  })
    .png()
    .toBuffer();
}

it('handles secure multipart image upload, validation, ownership, cover selection, and deletion', async () => {
  const hash = await hashPassword(password);
  const ownerEmail = email('ws-owner');
  const otherEmail = email('ws-other');
  const buyerEmail = email('buyer');

  await createUser({ email: ownerEmail, fullName: 'Owner Supply', role: 'WHOLESALER', passwordHash: hash });
  await createUser({ email: otherEmail, fullName: 'Other Supply', role: 'WHOLESALER', passwordHash: hash });
  await createUser({ email: buyerEmail, fullName: 'Buyer User', role: 'CUSTOMER', passwordHash: hash });

  const owner = request.agent(app);
  const other = request.agent(app);
  const buyer = request.agent(app);

  const ownerLogin = await owner.post('/api/auth/login').send({ email: ownerEmail, password }).expect(200);
  const otherLogin = await other.post('/api/auth/login').send({ email: otherEmail, password }).expect(200);
  await buyer.post('/api/auth/login').send({ email: buyerEmail, password }).expect(200);

  const prodRes = await owner
    .post('/api/products')
    .set('X-CSRF-Token', ownerLogin.body.csrfToken)
    .send({
      sku: `IMG-${crypto.randomBytes(3).toString('hex')}`,
      name: 'Studio Mechanical Keyboard',
      description: 'Test product for image upload',
      category: 'Accessories',
      price: '2450.00',
      initialStock: 10,
    })
    .expect(201);
  const productId = prodRes.body.product.id as string;

  // Reject SVG payload even with image/png mime header
  await owner
    .post(`/api/products/${productId}/images`)
    .set('X-CSRF-Token', ownerLogin.body.csrfToken)
    .attach('images', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), {
      filename: 'evil.png',
      contentType: 'image/png',
    })
    .expect(400);

  // Reject oversized file (> 5 MB)
  const oversized = Buffer.alloc(5 * 1024 * 1024 + 64, 0xff);
  await owner
    .post(`/api/products/${productId}/images`)
    .set('X-CSRF-Token', ownerLogin.body.csrfToken)
    .attach('images', oversized, { filename: 'huge.png', contentType: 'image/png' })
    .expect(413);

  // Cross-wholesaler upload blocked
  const pngA = await makePngBuffer(160, 160);
  const pngB = await makePngBuffer(200, 200);
  await other
    .post(`/api/products/${productId}/images`)
    .set('X-CSRF-Token', otherLogin.body.csrfToken)
    .attach('images', pngA, { filename: 'a.png', contentType: 'image/png' })
    .expect(403);

  // Valid upload of 2 images
  const uploadRes = await owner
    .post(`/api/products/${productId}/images`)
    .set('X-CSRF-Token', ownerLogin.body.csrfToken)
    .attach('images', pngA, { filename: 'first.png', contentType: 'image/png' })
    .attach('images', pngB, { filename: 'second.png', contentType: 'image/png' })
    .expect(201);

  expect(uploadRes.body.images).toHaveLength(2);
  expect(uploadRes.body.images[0].isCover).toBe(true);
  expect(uploadRes.body.images[1].isCover).toBe(false);

  const firstImg = uploadRes.body.images[0];
  const secondImg = uploadRes.body.images[1];
  const firstKey = path.basename(firstImg.url);
  const secondKey = path.basename(secondImg.url);
  createdFiles.push(path.join(getUploadsDir(), firstKey), path.join(getUploadsDir(), secondKey));

  // Buyer can fetch active product media; unauthenticated request is 401
  await request(app).get(firstImg.url).expect(401);
  const mediaRes = await buyer.get(firstImg.url).expect(200);
  expect(mediaRes.headers['content-type']).toContain('image/webp');

  // Set second image as cover
  const coverRes = await owner
    .patch(`/api/products/${productId}/images/${secondImg.id}/cover`)
    .set('X-CSRF-Token', ownerLogin.body.csrfToken)
    .expect(200);
  expect(coverRes.body.images.find((i: { id: string }) => i.id === secondImg.id)?.isCover).toBe(true);

  // Product detail includes coverImageUrl and images
  const detail = await buyer.get(`/api/products/${productId}`).expect(200);
  expect(detail.body.product.coverImageUrl).toBe(secondImg.url);
  expect(detail.body.product.images).toHaveLength(2);

  // Cross-wholesaler delete blocked
  await other
    .delete(`/api/products/${productId}/images/${firstImg.id}`)
    .set('X-CSRF-Token', otherLogin.body.csrfToken)
    .expect(403);

  // Owner deletes cover image -> remaining image becomes cover and file is removed from disk
  const delRes = await owner
    .delete(`/api/products/${productId}/images/${secondImg.id}`)
    .set('X-CSRF-Token', ownerLogin.body.csrfToken)
    .expect(200);
  expect(delRes.body.images).toHaveLength(1);
  expect(delRes.body.images[0].isCover).toBe(true);
  await expect(fs.access(path.join(getUploadsDir(), secondKey))).rejects.toThrow();

  // Deactivating product hides media from buyer (404) while owner can still access
  await owner
    .delete(`/api/products/${productId}`)
    .set('X-CSRF-Token', ownerLogin.body.csrfToken)
    .expect(204);
  await buyer.get(firstImg.url).expect(404);
  await owner.get(firstImg.url).expect(200);
});
