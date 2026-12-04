import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { defineConfig } from 'vitest/config';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(currentDir, '../.env') });

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error(
    'TEST_DATABASE_URL is required to run Vitest. Set TEST_DATABASE_URL in .env (never fall back to DATABASE_URL).',
  );
}

let parsedTestUrl: URL;
try {
  parsedTestUrl = new URL(testDatabaseUrl);
} catch {
  throw new Error('TEST_DATABASE_URL is not a valid URL.');
}

const testDbName = parsedTestUrl.pathname.replace(/^\//, '');
if (testDbName !== 'inventory_orders_test') {
  throw new Error(
    `Refusing to run Vitest against database "${testDbName}". Expected "inventory_orders_test".`,
  );
}

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    clearMocks: true,
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      TEST_DATABASE_URL: testDatabaseUrl,
      DATABASE_URL: testDatabaseUrl,
    },
  },
});
