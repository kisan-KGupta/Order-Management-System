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
  const auditLogs: StoredAuditLog[] = [];
  let nextUserId = 1;

  function reset() {
    users.length = 0;
    sessions.length = 0;
    auditLogs.length = 0;
    nextUserId = 1;
  }

  async function executeQuery(sql: string, params: unknown[] = []) {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (normalized === 'BEGIN' || normalized === 'COMMIT' || normalized === 'ROLLBACK') {
      return { rows: [], rowCount: 0 };
    }

    if (normalized === 'SELECT 1') {
      return { rows: [{ '?column?': 1 }], rowCount: 1 };
    }

    if (normalized.startsWith('SELECT id, email, password_hash, full_name, role, is_active, created_at FROM users WHERE email = $1')) {
      const email = params[0] as string;
      const found = users.find((u) => u.email === email);
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }

    if (normalized.startsWith('SELECT id, email, full_name, role, is_active, created_at FROM users WHERE id = $1')) {
      const id = params[0] as string;
      const found = users.find((u) => u.id === id);
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }

    if (normalized.startsWith('INSERT INTO users (email, password_hash, full_name, role, is_active)')) {
      const [email, passwordHash, fullName, role] = params as [
        string,
        string,
        string,
        StoredUser['role'],
      ];
      if (users.some((u) => u.email === email)) {
        const err = new Error('duplicate key value violates unique constraint') as Error & {
          code: string;
        };
        err.code = '23505';
        throw err;
      }
      const now = new Date();
      const user: StoredUser = {
        id: String(nextUserId++),
        email,
        password_hash: passwordHash,
        full_name: fullName,
        role,
        is_active: true,
        created_at: now,
        updated_at: now,
      };
      users.push(user);
      return { rows: [user], rowCount: 1 };
    }

    if (normalized.startsWith('SELECT id, email, full_name, role, is_active, created_at FROM users')) {
      let filtered = [...users];
      let idx = 0;
      if (normalized.includes('role = $')) {
        const role = params[idx++] as StoredUser['role'];
        filtered = filtered.filter((u) => u.role === role);
      }
      if (normalized.includes('is_active = $')) {
        const isActive = params[idx++] as boolean;
        filtered = filtered.filter((u) => u.is_active === isActive);
      }
      return { rows: filtered, rowCount: filtered.length };
    }

    if (normalized.startsWith('UPDATE users SET is_active = $2, updated_at = NOW() WHERE id = $1')) {
      const [id, isActive] = params as [string, boolean];
      const user = users.find((u) => u.id === id);
      if (!user) {
        return { rows: [], rowCount: 0 };
      }
      user.is_active = isActive;
      user.updated_at = new Date();
      return { rows: [user], rowCount: 1 };
    }

    if (normalized.startsWith('INSERT INTO sessions (sid, user_id, data, expires_at)')) {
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
      if (!session) {
        return { rows: [], rowCount: 0 };
      }
      const user = users.find((u) => u.id === session.user_id);
      if (!user) {
        return { rows: [], rowCount: 0 };
      }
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
      const before = sessions.length;
      for (let i = sessions.length - 1; i >= 0; i--) {
        if (sessions[i]?.sid === sid) {
          sessions.splice(i, 1);
        }
      }
      return { rows: [], rowCount: before - sessions.length };
    }

    if (normalized === 'DELETE FROM sessions WHERE user_id = $1') {
      const userId = params[0] as string;
      const before = sessions.length;
      for (let i = sessions.length - 1; i >= 0; i--) {
        if (sessions[i]?.user_id === userId) {
          sessions.splice(i, 1);
        }
      }
      return { rows: [], rowCount: before - sessions.length };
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

  return { users, sessions, auditLogs, reset, executeQuery };
});

vi.mock('../src/config/env.js', () => ({
  env: {
    NODE_ENV: 'test',
    PORT: 4000,
    CORS_ORIGIN: 'http://localhost:5173',
    DATABASE_URL: 'postgresql://mock:mock@localhost:5432/mock',
    SESSION_TTL_HOURS: 24,
    LOGIN_RATE_LIMIT_MAX: 5,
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

function extractSidCookie(setCookieHeader: string[] | undefined): string {
  const cookieLine = setCookieHeader?.find((c) => c.startsWith('sid='));
  if (!cookieLine) {
    throw new Error('Missing sid cookie in Set-Cookie header');
  }
  return cookieLine.split(';')[0] ?? '';
}

async function seedUser(params: {
  email: string;
  password: string;
  fullName: string;
  role: 'ADMIN' | 'WHOLESALER' | 'CUSTOMER';
  isActive?: boolean;
}): Promise<StoredUser> {
  const passwordHash = await hashPassword(params.password);
  const now = new Date();
  const user: StoredUser = {
    id: String(mockState.users.length + 1),
    email: params.email.toLowerCase(),
    password_hash: passwordHash,
    full_name: params.fullName,
    role: params.role,
    is_active: params.isActive ?? true,
    created_at: now,
    updated_at: now,
  };
  mockState.users.push(user);
  return user;
}

describe('Authentication, Sessions, CSRF, and Authorization Integration Tests', () => {
  beforeEach(() => {
    mockState.reset();
  });

  it('registers a customer, rejects role manipulation, and never exposes password hashes', async () => {
    const app = createApp();

    const escalated = await request(app).post('/api/auth/register').send({
      email: 'hacker@example.com',
      password: 'StrongPassword123!',
      fullName: 'Role Tamper',
      role: 'ADMIN',
    });

    expect(escalated.status).toBe(400);
    expect(escalated.body.error.code).toBe('VALIDATION_ERROR');

    const res = await request(app).post('/api/auth/register').send({
      email: 'Alice@Example.com',
      password: 'StrongPassword123!',
      fullName: 'Alice Customer',
    });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      email: 'alice@example.com',
      fullName: 'Alice Customer',
      role: 'CUSTOMER',
      isActive: true,
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.user.password_hash).toBeUndefined();

    const duplicate = await request(app).post('/api/auth/register').send({
      email: 'alice@example.com',
      password: 'StrongPassword123!',
      fullName: 'Alice Duplicate',
    });

    expect(duplicate.status).toBe(409);
  });

  it('prevents email enumeration on invalid credentials and disabled accounts', async () => {
    const app = createApp();
    await seedUser({
      email: 'active@example.com',
      password: 'StrongPassword123!',
      fullName: 'Active User',
      role: 'CUSTOMER',
      isActive: true,
    });
    await seedUser({
      email: 'disabled@example.com',
      password: 'StrongPassword123!',
      fullName: 'Disabled User',
      role: 'CUSTOMER',
      isActive: false,
    });

    const missingEmailRes = await request(app).post('/api/auth/login').send({
      email: 'nonexistent@example.com',
      password: 'StrongPassword123!',
    });

    const wrongPasswordRes = await request(app).post('/api/auth/login').send({
      email: 'active@example.com',
      password: 'WrongPassword123!',
    });

    const disabledAccountRes = await request(app).post('/api/auth/login').send({
      email: 'disabled@example.com',
      password: 'StrongPassword123!',
    });

    for (const res of [missingEmailRes, wrongPasswordRes, disabledAccountRes]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Invalid email or password',
        },
      });
    }
  });

  it('sets HttpOnly SameSite=Lax cookie, regenerates session on login, enforces CSRF, and invalidates session on logout', async () => {
    const app = createApp();
    await seedUser({
      email: 'customer@example.com',
      password: 'StrongPassword123!',
      fullName: 'Jane Customer',
      role: 'CUSTOMER',
    });

    const unauthMe = await request(app).get('/api/auth/me');
    expect(unauthMe.status).toBe(401);

    const login1 = await request(app).post('/api/auth/login').send({
      email: 'customer@example.com',
      password: 'StrongPassword123!',
    });

    expect(login1.status).toBe(200);
    expect(login1.body.user.passwordHash).toBeUndefined();
    expect(typeof login1.body.csrfToken).toBe('string');

    const setCookie1 = login1.headers['set-cookie'] as unknown as string[];
    const sidCookie1 = extractSidCookie(setCookie1);
    expect(setCookie1[0]).toContain('HttpOnly');
    expect(setCookie1[0]).toContain('SameSite=Lax');

    const meRes = await request(app).get('/api/auth/me').set('Cookie', sidCookie1);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('customer@example.com');

    // Logging in again with existing session cookie regenerates sid and invalidates old sid
    const login2 = await request(app)
      .post('/api/auth/login')
      .set('Cookie', sidCookie1)
      .send({
        email: 'customer@example.com',
        password: 'StrongPassword123!',
      });

    expect(login2.status).toBe(200);
    const sidCookie2 = extractSidCookie(login2.headers['set-cookie'] as unknown as string[]);
    expect(sidCookie2).not.toBe(sidCookie1);

    const oldSessionMe = await request(app).get('/api/auth/me').set('Cookie', sidCookie1);
    expect(oldSessionMe.status).toBe(401);

    // Logout without CSRF token must fail with 403
    const logoutNoCsrf = await request(app).post('/api/auth/logout').set('Cookie', sidCookie2);
    expect(logoutNoCsrf.status).toBe(403);
    expect(logoutNoCsrf.body.error.code).toBe('CSRF_INVALID');

    // Logout with valid CSRF token succeeds and invalidates session
    const logoutOk = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', sidCookie2)
      .set('X-CSRF-Token', login2.body.csrfToken);
    expect(logoutOk.status).toBe(204);

    const afterLogoutMe = await request(app).get('/api/auth/me').set('Cookie', sidCookie2);
    expect(afterLogoutMe.status).toBe(401);
  });

  it('enforces admin-only authorization, CSRF on admin mutations, and immediate session revocation on account deactivation', async () => {
    const app = createApp();
    const admin = await seedUser({
      email: 'admin@example.com',
      password: 'AdminPassword123!',
      fullName: 'System Admin',
      role: 'ADMIN',
    });
    const customer = await seedUser({
      email: 'customer@example.com',
      password: 'CustomerPassword123!',
      fullName: 'Regular Customer',
      role: 'CUSTOMER',
    });

    // Unauthenticated access to admin route
    const unauthAdmin = await request(app).get('/api/admin/users');
    expect(unauthAdmin.status).toBe(401);

    // Customer login and attempt to access admin endpoints (privilege escalation)
    const custLogin = await request(app).post('/api/auth/login').send({
      email: 'customer@example.com',
      password: 'CustomerPassword123!',
    });
    const custCookie = extractSidCookie(custLogin.headers['set-cookie'] as unknown as string[]);

    const custCreateWholesaler = await request(app)
      .post('/api/admin/wholesalers')
      .set('Cookie', custCookie)
      .set('X-CSRF-Token', custLogin.body.csrfToken)
      .send({
        email: 'ws@example.com',
        password: 'WholesalerPassword123!',
        fullName: 'Acme Wholesale',
      });
    expect(custCreateWholesaler.status).toBe(403);

    const custListUsers = await request(app).get('/api/admin/users').set('Cookie', custCookie);
    expect(custListUsers.status).toBe(403);

    // Admin login
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@example.com',
      password: 'AdminPassword123!',
    });
    const adminCookie = extractSidCookie(adminLogin.headers['set-cookie'] as unknown as string[]);
    const adminCsrf = adminLogin.body.csrfToken as string;

    // Missing CSRF on admin POST
    const missingCsrf = await request(app)
      .post('/api/admin/wholesalers')
      .set('Cookie', adminCookie)
      .send({
        email: 'ws@example.com',
        password: 'WholesalerPassword123!',
        fullName: 'Acme Wholesale',
      });
    expect(missingCsrf.status).toBe(403);

    // Admin creates wholesaler
    const createWs = await request(app)
      .post('/api/admin/wholesalers')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({
        email: 'ws@example.com',
        password: 'WholesalerPassword123!',
        fullName: 'Acme Wholesale',
      });
    expect(createWs.status).toBe(201);
    expect(createWs.body.user.role).toBe('WHOLESALER');
    expect(createWs.body.user.passwordHash).toBeUndefined();

    // Admin cannot deactivate self
    const selfDeactivate = await request(app)
      .patch(`/api/admin/users/${admin.id}/status`)
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ isActive: false });
    expect(selfDeactivate.status).toBe(400);

    // Admin deactivates customer -> customer's existing session is immediately invalidated
    const deactivateCustomer = await request(app)
      .patch(`/api/admin/users/${customer.id}/status`)
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ isActive: false });
    expect(deactivateCustomer.status).toBe(200);
    expect(deactivateCustomer.body.user.isActive).toBe(false);

    const custMeAfterDeactivate = await request(app)
      .get('/api/auth/me')
      .set('Cookie', custCookie);
    expect(custMeAfterDeactivate.status).toBe(401);
  });

  it('rate-limits repeated login attempts and sets Helmet security headers', async () => {
    const app = createApp();

    const health = await request(app).get('/api/health');
    expect(health.headers['x-content-type-options']).toBe('nosniff');

    for (let i = 0; i < 5; i++) {
      const res = await request(app).post('/api/auth/login').send({
        email: 'nobody@example.com',
        password: 'WrongPassword123!',
      });
      expect(res.status).toBe(401);
    }

    const rateLimited = await request(app).post('/api/auth/login').send({
      email: 'nobody@example.com',
      password: 'WrongPassword123!',
    });
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.body.error.code).toBe('TOO_MANY_REQUESTS');
  });
});
