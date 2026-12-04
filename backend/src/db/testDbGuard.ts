import type { Pool, PoolClient } from 'pg';

export const EXPECTED_TEST_DATABASE = 'inventory_orders_test';

export interface TestGuardOptions {
  nodeEnv?: string;
  testDatabaseUrl?: string;
}

export async function assertSafeTestDatabase(
  db: Pick<Pool | PoolClient, 'query'>,
  options: TestGuardOptions = {},
): Promise<void> {
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;
  if (nodeEnv !== 'test') {
    throw new Error(
      `Refusing destructive test database operation when NODE_ENV="${nodeEnv ?? ''}" (must be "test").`,
    );
  }

  const testDatabaseUrl = options.testDatabaseUrl ?? process.env.TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error(
      'TEST_DATABASE_URL is not configured. Refusing to run destructive test operations.',
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(testDatabaseUrl);
  } catch {
    throw new Error('TEST_DATABASE_URL is not a valid connection URL.');
  }

  const configuredDbName = parsedUrl.pathname.replace(/^\//, '');
  if (configuredDbName !== EXPECTED_TEST_DATABASE) {
    throw new Error(
      `Refusing destructive test operation: TEST_DATABASE_URL targets "${configuredDbName}", expected "${EXPECTED_TEST_DATABASE}".`,
    );
  }

  const result = await db.query<{ db_name: string }>('SELECT current_database() AS db_name');
  const actualDbName = result.rows[0]?.db_name;
  if (actualDbName !== EXPECTED_TEST_DATABASE) {
    throw new Error(
      `Refusing destructive test operation: connected to "${actualDbName ?? 'unknown'}", expected "${EXPECTED_TEST_DATABASE}".`,
    );
  }
}
