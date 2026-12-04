import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(currentDir, '../../../.env');

// Load root .env if present; in production/CI environment variables may already be injected.
dotenv.config({ path: rootEnvPath });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().url().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  MIGRATION_DATABASE_URL: z.string().min(1).optional(),
  TEST_DATABASE_URL: z.string().min(1).optional(),
  TEST_MIGRATION_DATABASE_URL: z.string().min(1).optional(),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(10),
});

export type Env = z.infer<typeof envSchema>;

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

const resolved = parsed.data;

if (resolved.NODE_ENV === 'test') {
  if (!resolved.TEST_DATABASE_URL) {
    console.error('TEST_DATABASE_URL is required when NODE_ENV=test. Refusing to fall back to DATABASE_URL.');
    process.exit(1);
  }

  let parsedTestUrl: URL;
  try {
    parsedTestUrl = new URL(resolved.TEST_DATABASE_URL);
  } catch {
    console.error('TEST_DATABASE_URL is not a valid PostgreSQL connection URL.');
    process.exit(1);
  }

  const testDbName = parsedTestUrl.pathname.replace(/^\//, '');
  if (testDbName !== 'inventory_orders_test') {
    console.error(
      `Unsafe TEST_DATABASE_URL database "${testDbName}". Expected "inventory_orders_test".`,
    );
    process.exit(1);
  }

  // Never allow test execution to fall back to the application database.
  resolved.DATABASE_URL = resolved.TEST_DATABASE_URL;
}

export const env: Env = resolved;
