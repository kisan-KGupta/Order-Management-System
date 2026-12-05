import type { PublicUser } from '../types/auth.js';
import { pool } from '../config/database.js';
import { createAuditLog } from '../repositories/auditLogRepository.js';
import { deleteSessionsByUserId } from '../repositories/sessionRepository.js';
import { findUserById } from '../repositories/userRepository.js';
import { BadRequestError, UnauthorizedError } from '../utils/errors.js';
import { hashPassword, verifyPassword } from '../utils/password.js';

export async function updateProfile(userId: string, fullName: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE users SET full_name = $2 WHERE id = $1 AND is_active', [
      userId,
      fullName,
    ]);
    const user = await findUserById(userId, client);
    if (!user?.isActive) throw new UnauthorizedError();
    await createAuditLog(
      { actorUserId: userId, entityId: userId, entityType: 'user', action: 'PROFILE_UPDATED' },
      client,
    );
    await client.query('COMMIT');
    return user;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function changePassword(userId: string, current: string, next: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE id = $1 AND is_active FOR UPDATE',
      [userId],
    );
    const record = result.rows[0];
    if (!record || !(await verifyPassword(record.password_hash, current))) {
      throw new BadRequestError('Current password is incorrect');
    }
    if (current === next) throw new BadRequestError('Choose a different new password');
    await client.query('UPDATE users SET password_hash = $2 WHERE id = $1', [
      userId,
      await hashPassword(next),
    ]);
    await deleteSessionsByUserId(userId, client);
    await createAuditLog(
      { actorUserId: userId, entityId: userId, entityType: 'user', action: 'PASSWORD_CHANGED' },
      client,
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function accountSummary(user: PublicUser) {
  const scope = user.role === 'WHOLESALER' ? 'wholesaler_id = $1' : 'customer_id = $1';
  const where = user.role === 'ADMIN' ? 'TRUE' : scope;
  const args = user.role === 'ADMIN' ? [] : [user.id];
  const orders = await pool.query(
    `SELECT count(*)::int AS count,
       count(*) FILTER (WHERE status='PENDING')::int AS pending,
       count(*) FILTER (WHERE status='CONFIRMED')::int AS confirmed,
       count(*) FILTER (WHERE status='SHIPPED')::int AS shipped,
       count(*) FILTER (WHERE status='DELIVERED')::int AS delivered,
       count(*) FILTER (WHERE status='CANCELLED')::int AS cancelled,
       coalesce(sum(total_amount) FILTER (WHERE status='DELIVERED'),0)::text AS value
     FROM orders WHERE ${where}`,
    args,
  );
  const activity = await pool.query(
    `WITH days AS (SELECT generate_series((now() AT TIME ZONE 'UTC')::date - 6, (now() AT TIME ZONE 'UTC')::date, '1 day')::date AS day),
      totals AS (SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*)::int AS count FROM orders
        WHERE ${where} AND created_at >= (((now() AT TIME ZONE 'UTC')::date - 6)::timestamp AT TIME ZONE 'UTC') GROUP BY 1)
     SELECT to_char(days.day,'YYYY-MM-DD') AS day, coalesce(totals.count,0) AS count
     FROM days LEFT JOIN totals USING(day) ORDER BY days.day`,
    args,
  );
  const stock =
    user.role === 'WHOLESALER'
      ? (
          await pool.query(
            'SELECT count(*)::int AS products, coalesce(sum(stock_quantity),0)::text AS units FROM products WHERE wholesaler_id=$1 AND deleted_at IS NULL',
            [user.id],
          )
        ).rows[0]
      : null;
  const recent =
    user.role === 'ADMIN'
      ? (
          await pool.query(
            'SELECT action, created_at AS date FROM audit_logs WHERE actor_user_id=$1 ORDER BY created_at DESC LIMIT 3',
            [user.id],
          )
        ).rows
      : [];
  return { orders: orders.rows[0], activity: activity.rows, stock, recent };
}
