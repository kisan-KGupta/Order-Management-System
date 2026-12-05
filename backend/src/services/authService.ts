import crypto from 'node:crypto';
import { env } from '../config/env.js';
import * as sessionRepository from '../repositories/sessionRepository.js';
import * as userRepository from '../repositories/userRepository.js';
import type { PublicUser } from '../types/auth.js';
import { UnauthorizedError } from '../utils/errors.js';
import { hashPassword, verifyDummyPassword, verifyPassword } from '../utils/password.js';

export interface LoginResult {
  user: PublicUser;
  sid: string;
  csrfToken: string;
  maxAgeMs: number;
}

export async function registerCustomer(input: {
  email: string;
  password: string;
  fullName: string;
}): Promise<PublicUser> {
  const passwordHash = await hashPassword(input.password);

  // Role is always hardcoded to CUSTOMER on self-registration.
  return userRepository.createUser({
    email: input.email,
    passwordHash,
    fullName: input.fullName,
    role: 'CUSTOMER',
  });
}

export async function login(input: {
  email: string;
  password: string;
  existingSid?: string;
}): Promise<LoginResult> {
  const userRecord = await userRepository.findUserByEmailForAuth(input.email);

  if (!userRecord) {
    await verifyDummyPassword(input.password);
    throw new UnauthorizedError('Invalid email or password');
  }

  const passwordValid = await verifyPassword(userRecord.passwordHash, input.password);
  if (!passwordValid || !userRecord.isActive) {
    // Return the same generic error for invalid password or deactivated account
    // to avoid leaking account existence or status.
    throw new UnauthorizedError('Invalid email or password');
  }

  // Regenerate session on login to prevent session fixation attacks.
  if (input.existingSid) {
    await sessionRepository.deleteSessionBySid(input.existingSid);
  }

  const sid = crypto.randomBytes(32).toString('hex');
  const csrfToken = crypto.randomBytes(32).toString('hex');
  const maxAgeMs = env.SESSION_TTL_HOURS * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + maxAgeMs);

  await sessionRepository.createSession({
    sid,
    userId: userRecord.id,
    verifiedHash: userRecord.passwordHash,
    csrfToken,
    expiresAt,
  });

  const publicUser: PublicUser = {
    id: userRecord.id,
    email: userRecord.email,
    fullName: userRecord.fullName,
    role: userRecord.role,
    isActive: userRecord.isActive,
    createdAt: userRecord.createdAt,
  };

  return {
    user: publicUser,
    sid,
    csrfToken,
    maxAgeMs,
  };
}

export async function logout(sid: string): Promise<void> {
  await sessionRepository.deleteSessionBySid(sid);
}
