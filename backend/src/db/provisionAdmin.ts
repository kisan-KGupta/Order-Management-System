import { Algorithm, hash } from '@node-rs/argon2';
import { z } from 'zod';
import { closePool, pool } from '../config/database.js';

const adminEnvSchema = z.object({
  ADMIN_EMAIL: z
    .string()
    .email()
    .transform((v) => v.trim().toLowerCase()),
  ADMIN_PASSWORD: z.string().min(12, 'ADMIN_PASSWORD must be at least 12 characters'),
  ADMIN_FULL_NAME: z.string().trim().min(2).max(120),
});

async function provisionAdmin(): Promise<void> {
  const parsed = adminEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error(
      'Invalid admin provisioning variables:',
      z.flattenError(parsed.error).fieldErrors,
    );
    process.exit(1);
  }

  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_FULL_NAME } = parsed.data;
  const passwordHash = await hash(ADMIN_PASSWORD, { algorithm: Algorithm.Argon2id });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query<{ id: string; role: string }>(
      'SELECT id, role FROM users WHERE email = $1',
      [ADMIN_EMAIL],
    );

    if (existing.rows.length > 0) {
      console.log(
        `User with email ${ADMIN_EMAIL} already exists (role: ${existing.rows[0]?.role}). Skipping.`,
      );
      await client.query('ROLLBACK');
      return;
    }

    const inserted = await client.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, role, is_active)
       VALUES ($1, $2, $3, 'ADMIN', TRUE)
       RETURNING id`,
      [ADMIN_EMAIL, passwordHash, ADMIN_FULL_NAME],
    );

    const adminId = inserted.rows[0]?.id;
    await client.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
       VALUES ($1, 'ADMIN_PROVISIONED', 'user', $1, $2::jsonb)`,
      [adminId, JSON.stringify({ email: ADMIN_EMAIL })],
    );

    await client.query('COMMIT');
    console.log(`Provisioned ADMIN account (id: ${adminId}) for ${ADMIN_EMAIL}.`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await closePool();
  }
}

provisionAdmin().catch((err) => {
  console.error('Admin provisioning failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
