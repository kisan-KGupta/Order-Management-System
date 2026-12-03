import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/database.js', () => ({
  checkDatabaseHealth: vi.fn(),
  closePool: vi.fn(),
  pool: {},
}));

import { createApp } from '../src/app.js';
import { checkDatabaseHealth } from '../src/config/database.js';

describe('Health and Error Handling', () => {
  it('returns 200 OK when database is connected', async () => {
    vi.mocked(checkDatabaseHealth).mockResolvedValueOnce(true);
    const app = createApp();

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'connected' });
  });

  it('returns 503 when database is disconnected', async () => {
    vi.mocked(checkDatabaseHealth).mockResolvedValueOnce(false);
    const app = createApp();

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'degraded', database: 'disconnected' });
  });

  it('returns consistent 404 JSON error without stack trace for unknown routes', async () => {
    const app = createApp();

    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Endpoint not found',
      },
    });
  });
});
