import './loadEnv.js';
import { z } from 'zod';

const baseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().url().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1).optional(),
  MIGRATION_DATABASE_URL: z.string().min(1).optional(),
  TEST_DATABASE_URL: z.string().min(1).optional(),
  TEST_MIGRATION_DATABASE_URL: z.string().min(1).optional(),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(10),
});

export interface Env {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  CORS_ORIGIN: string;
  DATABASE_URL: string;
  MIGRATION_DATABASE_URL?: string;
  TEST_DATABASE_URL?: string;
  TEST_MIGRATION_DATABASE_URL?: string;
  SESSION_TTL_HOURS: number;
  LOGIN_RATE_LIMIT_MAX: number;
}

const parsed = baseEnvSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

const raw = parsed.data;
let activeDatabaseUrl: string;

if (raw.NODE_ENV === 'test') {
  if (!raw.TEST_DATABASE_URL) {
    console.error(
      'TEST_DATABASE_URL is required when NODE_ENV=test. Refusing to fall back to DATABASE_URL.',
    );
    process.exit(1);
  }

  let parsedTestUrl: URL;
  try {
    parsedTestUrl = new URL(raw.TEST_DATABASE_URL);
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

  activeDatabaseUrl = raw.TEST_DATABASE_URL;
} else {
  if (!raw.DATABASE_URL) {
    console.error('DATABASE_URL is required in .env when NODE_ENV is not "test".');
    process.exit(1);
  }
  activeDatabaseUrl = raw.DATABASE_URL;
}

export const env: Env = {
  ...raw,
  DATABASE_URL: activeDatabaseUrl,
};
