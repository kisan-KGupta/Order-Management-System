import { pool } from '../config/database.js';
import * as auditLogRepository from '../repositories/auditLogRepository.js';
import * as sessionRepository from '../repositories/sessionRepository.js';
import * as userRepository from '../repositories/userRepository.js';
import type { PublicUser, UserRole } from '../types/auth.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';
import { hashPassword } from '../utils/password.js';

export async function createWholesaler(
  actorUserId: string,
  input: {
    email: string;
    password: string;
    fullName: string;
  },
): Promise<PublicUser> {
  const passwordHash = await hashPassword(input.password);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const wholesaler = await userRepository.createUser(
      {
        email: input.email,
        passwordHash,
        fullName: input.fullName,
        role: 'WHOLESALER',
      },
      client,
    );

    await auditLogRepository.createAuditLog(
      {
        actorUserId,
        action: 'WHOLESALER_CREATED',
        entityType: 'user',
        entityId: wholesaler.id,
        metadata: { email: wholesaler.email },
      },
      client,
    );

    await client.query('COMMIT');
    return wholesaler;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function listUsers(filters: {
  role?: UserRole;
  isActive?: boolean;
}): Promise<PublicUser[]> {
  return userRepository.listUsers(filters);
}

export async function updateUserStatus(
  actorUserId: string,
  targetUserId: string,
  isActive: boolean,
): Promise<PublicUser> {
  if (actorUserId === targetUserId && !isActive) {
    throw new BadRequestError('Administrators cannot deactivate their own account');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const updatedUser = await userRepository.updateUserStatus(targetUserId, isActive, client);
    if (!updatedUser) {
      throw new NotFoundError('User not found');
    }

    if (!isActive) {
      await sessionRepository.deleteSessionsByUserId(targetUserId, client);
    }

    await auditLogRepository.createAuditLog(
      {
        actorUserId,
        action: 'USER_STATUS_UPDATED',
        entityType: 'user',
        entityId: updatedUser.id,
        metadata: { isActive },
      },
      client,
    );

    await client.query('COMMIT');
    return updatedUser;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function listAuditLogs(filters: {
  actorUserId?: string;
  action?: string;
  page: number;
  limit: number;
}): Promise<{
  items: auditLogRepository.AuditLogRecord[];
  page: number;
  limit: number;
  total: number;
}> {
  const { items, total } = await auditLogRepository.listAuditLogs(filters);
  return {
    items,
    page: filters.page,
    limit: filters.limit,
    total,
  };
}
