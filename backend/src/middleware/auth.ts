import type { NextFunction, Request, RequestHandler, Response } from 'express';
import * as sessionRepository from '../repositories/sessionRepository.js';
import type { UserRole } from '../types/auth.js';
import { clearSessionCookie, SESSION_COOKIE_NAME } from '../utils/cookies.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

export async function authenticateSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const sid = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof sid !== 'string' || sid.length === 0) {
      next();
      return;
    }

    const record = await sessionRepository.findSessionWithUser(sid);
    if (!record) {
      clearSessionCookie(res);
      next();
      return;
    }

    if (record.session.expiresAt.getTime() <= Date.now()) {
      await sessionRepository.deleteSessionBySid(sid);
      clearSessionCookie(res);
      next();
      return;
    }

    if (!record.user.isActive) {
      await sessionRepository.deleteSessionsByUserId(record.user.id);
      clearSessionCookie(res);
      next();
      return;
    }

    req.user = record.user;
    req.session = record.session;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user || !req.session || !req.user.isActive) {
    next(new UnauthorizedError());
    return;
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !req.session || !req.user.isActive) {
      next(new UnauthorizedError());
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(new ForbiddenError());
      return;
    }

    next();
  };
}
