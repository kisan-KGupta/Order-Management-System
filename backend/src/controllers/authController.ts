import * as accountService from '../services/accountService.js';
import type { NextFunction, Request, Response } from 'express';
import * as authService from '../services/authService.js';
import { clearSessionCookie, SESSION_COOKIE_NAME, setSessionCookie } from '../utils/cookies.js';
import type { LoginInput, RegisterInput } from '../validators/authSchemas.js';

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = req.body as RegisterInput;
    const user = await authService.registerCustomer(input);
    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = req.body as LoginInput;
    const existingSid =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
        ? req.cookies[SESSION_COOKIE_NAME]
        : undefined;

    const result = await authService.login({
      ...input,
      existingSid,
    });

    setSessionCookie(res, result.sid, result.maxAgeMs);
    res.status(200).json({
      user: result.user,
      csrfToken: result.csrfToken,
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (req.session) {
      await authService.logout(req.session.sid);
    }
    clearSessionCookie(res);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

export function me(req: Request, res: Response): void {
  res.status(200).json({
    user: req.user,
    csrfToken: req.session?.csrfToken,
  });
}
export async function profile(req: Request, res: Response, next: NextFunction) {
  try {
    res.json({ user: await accountService.updateProfile(req.user!.id, req.body.fullName) });
  } catch (error) {
    next(error);
  }
}

export async function password(req: Request, res: Response, next: NextFunction) {
  try {
    await accountService.changePassword(
      req.user!.id,
      req.body.currentPassword,
      req.body.newPassword,
    );
    clearSessionCookie(res);
    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
}

export async function summary(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await accountService.accountSummary(req.user!));
  } catch (error) {
    next(error);
  }
}
