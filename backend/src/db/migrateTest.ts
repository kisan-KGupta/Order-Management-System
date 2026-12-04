import '../config/loadEnv.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { runMigrations } from './migrate.js';
import { EXPECTED_TEST_DATABASE } from './testDbGuard.js';

export async function runTestMigrations(): Promise<string[]> {
  const testMigrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;
  if (!testMigrationUrl) {
    throw new Error(
      'TEST_MIGRATION_DATABASE_URL is required for test migrations. Never fall back to MIGRATION_DATABASE_URL or DATABASE_URL.',
    );
  }

  const parsedUrl = new URL(testMigrationUrl);
  const targetDb = parsedUrl.pathname.replace(/^\//, '');
  if (targetDb !== EXPECTED_TEST_DATABASE) {
    throw new Error(
      `Refusing to run test migrations against "${targetDb}". Expected "${EXPECTED_TEST_DATABASE}".`,
    );
  }

  const verifyPool = new Pool({ connectionString: testMigrationUrl });
  try {
    const res = await verifyPool.query<{ db_name: string }>('SELECT current_database() AS db_name');
    if (res.rows[0]?.db_name !== EXPECTED_TEST_DATABASE) {
      throw new Error(
        `Refusing test migrations: connected to "${res.rows[0]?.db_name ?? 'unknown'}", expected "${EXPECTED_TEST_DATABASE}".`,
      );
    }
  } finally {
    await verifyPool.end();
  }

  const applied = await runMigrations(testMigrationUrl);

  const grantPool = new Pool({ connectionString: testMigrationUrl });
  try {
    await grantPool.query('GRANT USAGE ON SCHEMA public TO test_user');
    await grantPool.query(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO test_user',
    );
    await grantPool.query('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO test_user');
  } finally {
    await grantPool.end();
  }

  return applied;
}

const isDirectExecution =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runTestMigrations()
    .then((applied) => {
      if (applied.length === 0) {
        console.log('No pending test migrations.');
      } else {
        console.log('Applied test migrations:', applied.join(', '));
      }
      process.exit(0);
    })
    .catch((err) => {
      const message =
        err instanceof AggregateError
          ? err.errors.map((e) => (e instanceof Error ? e.message : String(e))).join('; ')
          : err instanceof Error
            ? err.message
            : String(err);
      console.error('Test migration failed:', message);
      process.exit(1);
    });
}
