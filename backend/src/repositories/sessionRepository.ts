import { UnauthorizedError } from '../utils/errors.js';
import type { Pool, PoolClient } from 'pg';
import { pool } from '../config/database.js';
import type { PublicUser, SessionData, UserRole } from '../types/auth.js';

type Queryable = Pool | PoolClient;

interface SessionWithUserRow {
  sid: string;
  user_id: string;
  data: { csrfToken?: string };
  expires_at: Date;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  user_created_at: Date;
}

export async function createSession(
  params: {
    sid: string;
    userId: string;
    csrfToken: string;
    expiresAt: Date;
    verifiedHash: string;
  },
  db: Queryable = pool,
): Promise<void> {
  const inserted = await db.query(
    `INSERT INTO sessions (sid, user_id, data, expires_at)
     SELECT $1, id, $3::jsonb, $4 FROM users WHERE id = $2 AND is_active AND password_hash = $5 FOR SHARE`,
    [
      params.sid,
      params.userId,
      JSON.stringify({ csrfToken: params.csrfToken }),
      params.expiresAt,
      params.verifiedHash,
    ],
  );
  if (!inserted.rowCount) throw new UnauthorizedError('Invalid email or password');
}

export async function findSessionWithUser(
  sid: string,
  db: Queryable = pool,
): Promise<{ session: SessionData; user: PublicUser } | null> {
  const result = await db.query<SessionWithUserRow>(
    `SELECT
       s.sid,
       s.user_id,
       s.data,
       s.expires_at,
       u.email,
       u.full_name,
       u.role,
       u.is_active,
       u.created_at AS user_created_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.sid = $1`,
    [sid],
  );

  const row = result.rows[0];
  if (!row || typeof row.data?.csrfToken !== 'string') {
    return null;
  }

  return {
    session: {
      sid: row.sid,
      userId: row.user_id,
      csrfToken: row.data.csrfToken,
      expiresAt: row.expires_at,
    },
    user: {
      id: row.user_id,
      email: row.email,
      fullName: row.full_name,
      role: row.role,
      isActive: row.is_active,
      createdAt: row.user_created_at.toISOString(),
    },
  };
}

export async function deleteSessionBySid(sid: string, db: Queryable = pool): Promise<void> {
  await db.query('DELETE FROM sessions WHERE sid = $1', [sid]);
}

export async function deleteSessionsByUserId(userId: string, db: Queryable = pool): Promise<void> {
  await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
}
