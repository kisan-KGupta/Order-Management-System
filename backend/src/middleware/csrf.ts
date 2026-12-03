import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { AppError, UnauthorizedError } from '../utils/errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  if (!req.session) {
    next(new UnauthorizedError());
    return;
  }

  const providedToken = req.header('x-csrf-token');
  if (!providedToken) {
    next(new AppError(403, 'CSRF_INVALID', 'Invalid or missing CSRF token'));
    return;
  }

  const expectedBuf = Buffer.from(req.session.csrfToken, 'utf8');
  const providedBuf = Buffer.from(providedToken, 'utf8');

  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    next(new AppError(403, 'CSRF_INVALID', 'Invalid or missing CSRF token'));
    return;
  }

  next();
}
