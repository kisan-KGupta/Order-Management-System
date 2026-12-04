import '../config/loadEnv.js';
import { Pool } from 'pg';
import { EXPECTED_TEST_DATABASE } from './testDbGuard.js';

async function setupTestDatabase(): Promise<void> {
  const adminConnStr = process.env.MIGRATION_DATABASE_URL;
  const testMigrationConnStr = process.env.TEST_MIGRATION_DATABASE_URL;

  const missing: string[] = [];
  if (!adminConnStr) missing.push('MIGRATION_DATABASE_URL');
  if (!testMigrationConnStr) missing.push('TEST_MIGRATION_DATABASE_URL');

  if (missing.length > 0 || !adminConnStr || !testMigrationConnStr) {
    console.error(
      `Missing required environment variable(s) in root .env: ${missing.join(', ')}.`,
    );
    process.exit(1);
  }

  const parsedTestUrl = new URL(testMigrationConnStr);
  if (parsedTestUrl.pathname.replace(/^\//, '') !== EXPECTED_TEST_DATABASE) {
    console.error(`TEST_MIGRATION_DATABASE_URL must target "${EXPECTED_TEST_DATABASE}".`);
    process.exit(1);
  }

  const testDbPassword = process.env.TEST_DB_PASSWORD ?? 'change_me_test_password';
  const adminPool = new Pool({ connectionString: adminConnStr });

  try {
    // 1. Create restricted test_user role if missing (without touching application tables/rows).
    const roleCheck = await adminPool.query<{ exists: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'test_user') AS exists",
    );
    if (!roleCheck.rows[0]?.exists) {
      const escapedPassword = testDbPassword.replace(/'/g, "''");
      await adminPool.query(
        `CREATE ROLE test_user WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION PASSWORD '${escapedPassword}'`,
      );
      console.log('Created restricted PostgreSQL role: test_user.');
    }

    // 2. Ensure test_user cannot connect to the application database (including via PUBLIC).
    await adminPool.query('REVOKE CONNECT ON DATABASE inventory_orders FROM PUBLIC');
    await adminPool.query('REVOKE ALL ON DATABASE inventory_orders FROM test_user');
    await adminPool.query('GRANT CONNECT ON DATABASE inventory_orders TO app_user');

    // 3. Create inventory_orders_test database if missing.
    const dbCheck = await adminPool.query<{ exists: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1) AS exists',
      [EXPECTED_TEST_DATABASE],
    );
    if (!dbCheck.rows[0]?.exists) {
      await adminPool.query(`CREATE DATABASE ${EXPECTED_TEST_DATABASE}`);
      console.log(`Created dedicated test database: ${EXPECTED_TEST_DATABASE}.`);
    }

    await adminPool.query(`REVOKE CONNECT ON DATABASE ${EXPECTED_TEST_DATABASE} FROM PUBLIC`);
    await adminPool.query(`REVOKE ALL ON DATABASE ${EXPECTED_TEST_DATABASE} FROM app_user`);
    await adminPool.query(`GRANT CONNECT ON DATABASE ${EXPECTED_TEST_DATABASE} TO test_user`);
  } finally {
    await adminPool.end();
  }

  // 4. Configure schema and default privileges inside inventory_orders_test.
  const testAdminPool = new Pool({ connectionString: testMigrationConnStr });
  try {
    const dbRes = await testAdminPool.query<{ db_name: string }>(
      'SELECT current_database() AS db_name',
    );
    if (dbRes.rows[0]?.db_name !== EXPECTED_TEST_DATABASE) {
      throw new Error('Connected to unexpected database while configuring test privileges.');
    }

    await testAdminPool.query('GRANT USAGE ON SCHEMA public TO test_user');
    await testAdminPool.query(
      'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO test_user',
    );
    await testAdminPool.query(
      'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO test_user',
    );
    console.log(`Configured permissions on ${EXPECTED_TEST_DATABASE} for test_user.`);
  } finally {
    await testAdminPool.end();
  }
}

setupTestDatabase().catch((err) => {
  const message =
    err instanceof AggregateError
      ? err.errors.map((e) => (e instanceof Error ? e.message : String(e))).join('; ')
      : err instanceof Error
        ? err.message
        : String(err);
  console.error('Test database setup failed:', message);
  process.exit(1);
});
