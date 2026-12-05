import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';
import { z } from 'zod';
import { closePool, pool } from '../config/database.js';
import { env } from '../config/env.js';
import { hashPassword, verifyPassword } from '../utils/password.js';

const emailSchema = z
  .string()
  .trim()
  .email('Invalid email address')
  .max(255)
  .transform((value) => value.toLowerCase());

const passwordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(128, 'Password must not exceed 128 characters');

function promptEmail(): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question('Admin email: ', (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

function promptMaskedPassword(promptText: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error('Interactive TTY terminal is required for masked password input.'));
      return;
    }

    process.stdout.write(promptText);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';

    const cleanup = () => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(Boolean(wasRaw));
      stdin.pause();
    };

    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          process.stdout.write('\n');
          cleanup();
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          // Ctrl+C
          process.stdout.write('\n');
          cleanup();
          reject(new Error('Password entry cancelled by user.'));
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write('\b \b');
          }
          continue;
        }
        value += ch;
        process.stdout.write('*');
      }
    };

    stdin.on('data', onData);
  });
}

async function resetAdminPassword(): Promise<void> {
  if (process.env.NODE_ENV === 'test' || env.NODE_ENV === 'test') {
    throw new Error('Refusing to run db:reset-admin-password when NODE_ENV=test.');
  }

  const rawEmail = await promptEmail();
  const parsedEmail = emailSchema.safeParse(rawEmail);
  if (!parsedEmail.success) {
    throw new Error(parsedEmail.error.issues[0]?.message ?? 'Invalid email address');
  }
  const email = parsedEmail.data;

  const newPassword = await promptMaskedPassword('New admin password (min 12 chars): ');
  const parsedPassword = passwordSchema.safeParse(newPassword);
  if (!parsedPassword.success) {
    throw new Error(parsedPassword.error.issues[0]?.message ?? 'Invalid password');
  }

  const confirmPassword = await promptMaskedPassword('Confirm new admin password: ');
  if (newPassword !== confirmPassword) {
    throw new Error('Passwords do not match.');
  }

  await resetVerifiedAdmin(email, newPassword);
}

export async function resetVerifiedAdmin(address: string, password: string) {
  const email = emailSchema.parse(address);
  const newPassword = passwordSchema.parse(password);
  if (env.NODE_ENV === 'test') throw new Error('Admin recovery requires the application database');
  const client = await pool.connect();
  try {
    const dbCheck = await client.query<{ db_name: string }>('SELECT current_database() AS db_name');
    const dbName = dbCheck.rows[0]?.db_name;
    if (dbName !== 'inventory_orders') {
      throw new Error(
        `Refusing to reset admin password on database "${dbName ?? 'unknown'}". Expected "inventory_orders".`,
      );
    }

    await client.query('BEGIN');

    const userRes = await client.query<{
      id: string;
      email: string;
      role: string;
      is_active: boolean;
    }>('SELECT id, email, role, is_active FROM users WHERE email = $1 FOR UPDATE', [email]);

    const adminUser = userRes.rows[0];
    if (!adminUser) {
      throw new Error(`No user found with email ${email}.`);
    }
    if (adminUser.role !== 'ADMIN') {
      throw new Error(`User ${email} is not an ADMIN account.`);
    }
    if (!adminUser.is_active) {
      throw new Error(`Admin account ${email} is currently deactivated.`);
    }

    const passwordHash = await hashPassword(newPassword);

    const updatedRes = await client.query<{ id: string; password_hash: string }>(
      `UPDATE users
       SET password_hash = $2, updated_at = NOW()
       WHERE id = $1 AND role = 'ADMIN'
       RETURNING id, password_hash`,
      [adminUser.id, passwordHash],
    );

    const updatedHash = updatedRes.rows[0]?.password_hash;
    if (!updatedHash) {
      throw new Error('Failed to update admin password hash.');
    }

    const verified = await verifyPassword(updatedHash, newPassword);
    if (!verified) {
      throw new Error('Post-update password verification failed. Rolling back.');
    }

    await client.query('DELETE FROM sessions WHERE user_id = $1', [adminUser.id]);

    await client.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
       VALUES ($1, 'ADMIN_PASSWORD_RESET', 'user', $1, $2::jsonb)`,
      [adminUser.id, JSON.stringify({ email: adminUser.email })],
    );

    await client.query('COMMIT');
    console.log('Admin password verified and previous sessions revoked.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  resetAdminPassword()
    .catch((err) => {
      console.error(
        'Admin password reset failed:',
        err instanceof Error ? err.message : 'Unknown error',
      );
      process.exitCode = 1;
    })
    .finally(closePool);
}
