import { describe, expect, it, vi } from 'vitest';
import { assertSafeTestDatabase } from '../src/db/testDbGuard.js';

describe('Test Database Safety Guard (SEC-10)', () => {
  it('rejects destructive operations when NODE_ENV is not test', async () => {
    const query = vi.fn();

    await expect(
      assertSafeTestDatabase(
        { query },
        {
          nodeEnv: 'development',
          testDatabaseUrl: 'postgresql://test_user:pass@localhost:5432/inventory_orders_test',
        },
      ),
    ).rejects.toThrow('NODE_ENV');

    expect(query).not.toHaveBeenCalled();
  });

  it('rejects destructive operations when TEST_DATABASE_URL is missing', async () => {
    const query = vi.fn();

    await expect(
      assertSafeTestDatabase(
        { query },
        {
          nodeEnv: 'test',
          testDatabaseUrl: '',
        },
      ),
    ).rejects.toThrow('TEST_DATABASE_URL');

    expect(query).not.toHaveBeenCalled();
  });

  it('rejects TEST_DATABASE_URL targeting the application database', async () => {
    const query = vi.fn();

    await expect(
      assertSafeTestDatabase(
        { query },
        {
          nodeEnv: 'test',
          testDatabaseUrl: 'postgresql://app_user:pass@localhost:5432/inventory_orders',
        },
      ),
    ).rejects.toThrow('inventory_orders_test');

    expect(query).not.toHaveBeenCalled();
  });

  it('rejects connections whose actual current_database() is not inventory_orders_test', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [{ db_name: 'inventory_orders' }] });

    await expect(
      assertSafeTestDatabase(
        { query },
        {
          nodeEnv: 'test',
          testDatabaseUrl: 'postgresql://test_user:pass@localhost:5432/inventory_orders_test',
        },
      ),
    ).rejects.toThrow('inventory_orders_test');
  });

  it('allows execution only when NODE_ENV=test and current_database() is inventory_orders_test', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [{ db_name: 'inventory_orders_test' }] });

    await expect(
      assertSafeTestDatabase(
        { query },
        {
          nodeEnv: 'test',
          testDatabaseUrl: 'postgresql://test_user:pass@localhost:5432/inventory_orders_test',
        },
      ),
    ).resolves.toBeUndefined();
  });
});
