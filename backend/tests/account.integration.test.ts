import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closePool, pool } from '../src/config/database.js';
import { assertSafeTestDatabase } from '../src/db/testDbGuard.js';
import { runTestMigrations } from '../src/db/migrateTest.js';
import { createUser } from '../src/repositories/userRepository.js';
import { hashPassword } from '../src/utils/password.js';

const app = createApp();
const password = crypto.randomBytes(20).toString('hex');
const address = (name: string) => name + '-' + crypto.randomUUID() + '@example.test';
beforeAll(async () => {
  await runTestMigrations();
  await assertSafeTestDatabase(pool);
});
afterAll(closePool);

it('limits profile edits to the signed-in user and revokes every session on password change', async () => {
  const email = address('account');
  const user = await createUser({
    email,
    fullName: 'Account fixture',
    role: 'CUSTOMER',
    passwordHash: await hashPassword(password),
  });
  const agent = request.agent(app);
  const second = request.agent(app);
  const login = await agent.post('/api/auth/login').send({ email, password }).expect(200);
  await second.post('/api/auth/login').send({ email, password }).expect(200);
  const csrf = login.body.csrfToken;
  await agent.patch('/api/auth/profile').send({ fullName: 'Changed' }).expect(403);
  await agent
    .patch('/api/auth/profile')
    .set('X-CSRF-Token', csrf)
    .send({ fullName: 'Changed', role: 'ADMIN' })
    .expect(400);
  const edit = await agent
    .patch('/api/auth/profile')
    .set('X-CSRF-Token', csrf)
    .send({ fullName: 'Updated name' })
    .expect(200);
  expect(edit.body.user).toMatchObject({ id: user.id, fullName: 'Updated name', role: 'CUSTOMER' });
  expect(edit.body.user).not.toHaveProperty('passwordHash');
  const next = crypto.randomBytes(22).toString('hex');
  const change = { currentPassword: password, newPassword: next, confirmation: next };
  await request(app).post('/api/auth/password').send(change).expect(401);
  await agent.post('/api/auth/password').send(change).expect(403);
  await agent
    .post('/api/auth/password')
    .set('X-CSRF-Token', csrf)
    .send({ ...change, currentPassword: 'incorrect' })
    .expect(400);
  await agent
    .post('/api/auth/password')
    .set('X-CSRF-Token', csrf)
    .send({ ...change, confirmation: password })
    .expect(400);
  await agent.post('/api/auth/password').set('X-CSRF-Token', csrf).send(change).expect(204);
  await second.get('/api/auth/me').expect(401);
  await request(app).post('/api/auth/login').send({ email, password }).expect(401);
  await request(app).post('/api/auth/login').send({ email, password: next }).expect(200);
  const logs = await pool.query(
    'SELECT action,metadata FROM audit_logs WHERE actor_user_id=$1 ORDER BY id',
    [user.id],
  );
  expect(logs.rows.map((row) => row.action)).toEqual(['PROFILE_UPDATED', 'PASSWORD_CHANGED']);
  expect(logs.rows.every((row) => Object.keys(row.metadata).length === 0)).toBe(true);
});

it('scopes inactive inventory to its supplier and preserves stock on reactivation', async () => {
  const hash = await hashPassword(password);
  const suppliers = await Promise.all(
    ['first', 'second'].map(async (name) => {
      const email = address(name);
      await createUser({
        email,
        fullName: 'Supplier ' + name,
        role: 'WHOLESALER',
        passwordHash: hash,
      });
      const agent = request.agent(app);
      const login = await agent.post('/api/auth/login').send({ email, password }).expect(200);
      return { agent, csrf: login.body.csrfToken };
    }),
  );
  const [owner, other] = suppliers as [(typeof suppliers)[number], (typeof suppliers)[number]];
  const res = await owner.agent
    .post('/api/products')
    .set('X-CSRF-Token', owner.csrf)
    .send({
      sku: 'CHECK',
      name: 'Backup drive',
      description: 'Portable storage',
      category: 'Storage',
      price: '100.00',
      initialStock: 3,
    })
    .expect(201);
  const id = res.body.product.id;
  await owner.agent
    .delete('/api/products/' + id)
    .set('X-CSRF-Token', owner.csrf)
    .expect(204);
  const theirs = await other.agent.get('/api/products/archived').expect(200);
  expect(theirs.body.items.map((item: { id: string }) => item.id)).not.toContain(id);
  await other.agent
    .post('/api/products/' + id + '/activate')
    .set('X-CSRF-Token', other.csrf)
    .expect(404);
  await owner.agent
    .post('/api/products/' + id + '/activate')
    .set('X-CSRF-Token', owner.csrf)
    .expect(204);
  const listed = await owner.agent
    .get('/api/products?category=Storage&sort=price-low&search=Backup&inStock=true&page=1&limit=10')
    .expect(200);
  expect(listed.body.items.find((item: { id: string }) => item.id === id)).toMatchObject({
    stockQuantity: 3,
    category: 'Storage',
  });
  const emptyCategory = await owner.agent
    .get('/api/products?category=Audio&search=Backup&inStock=true&page=1&limit=10')
    .expect(200);
  expect(emptyCategory.body.items.map((item: { id: string }) => item.id)).not.toContain(id);
});
