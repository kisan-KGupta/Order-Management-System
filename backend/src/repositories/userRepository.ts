import type { Pool, PoolClient } from 'pg';
import { pool } from '../config/database.js';
import type { InternalUser, PublicUser, UserRole } from '../types/auth.js';

type Queryable = Pool | PoolClient;

interface UserRow {
  id: string;
  email: string;
  password_hash?: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: Date;
}

function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    isActive: row.is_active,
    createdAt: row.created_at.toISOString(),
  };
}

export async function findUserByEmailForAuth(
  email: string,
  db: Queryable = pool,
): Promise<InternalUser | null> {
  const result = await db.query<UserRow & { password_hash: string }>(
    `SELECT id, email, password_hash, full_name, role, is_active, created_at
     FROM users
     WHERE email = $1`,
    [email],
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  return {
    ...toPublicUser(row),
    passwordHash: row.password_hash,
  };
}

export async function findUserById(
  id: string,
  db: Queryable = pool,
): Promise<PublicUser | null> {
  const result = await db.query<UserRow>(
    `SELECT id, email, full_name, role, is_active, created_at
     FROM users
     WHERE id = $1`,
    [id],
  );

  const row = result.rows[0];
  return row ? toPublicUser(row) : null;
}

export async function createUser(
  params: {
    email: string;
    passwordHash: string;
    fullName: string;
    role: UserRole;
  },
  db: Queryable = pool,
): Promise<PublicUser> {
  const result = await db.query<UserRow>(
    `INSERT INTO users (email, password_hash, full_name, role, is_active)
     VALUES ($1, $2, $3, $4, TRUE)
     RETURNING id, email, full_name, role, is_active, created_at`,
    [params.email, params.passwordHash, params.fullName, params.role],
  );

  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to create user record');
  }
  return toPublicUser(row);
}

export async function listUsers(
  filters: {
    role?: UserRole;
    isActive?: boolean;
  },
  db: Queryable = pool,
): Promise<PublicUser[]> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (filters.role !== undefined) {
    values.push(filters.role);
    conditions.push(`role = $${values.length}`);
  }

  if (filters.isActive !== undefined) {
    values.push(filters.isActive);
    conditions.push(`is_active = $${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await db.query<UserRow>(
    `SELECT id, email, full_name, role, is_active, created_at
     FROM users
     ${whereClause}
     ORDER BY id ASC`,
    values,
  );

  return result.rows.map(toPublicUser);
}

export async function updateUserStatus(
  userId: string,
  isActive: boolean,
  db: Queryable = pool,
): Promise<PublicUser | null> {
  const result = await db.query<UserRow>(
    `UPDATE users
     SET is_active = $2, updated_at = NOW()
     WHERE id = $1
     RETURNING id, email, full_name, role, is_active, created_at`,
    [userId, isActive],
  );

  const row = result.rows[0];
  return row ? toPublicUser(row) : null;
}
