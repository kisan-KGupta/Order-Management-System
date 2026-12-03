import type { NextFunction, Request, Response } from 'express';
import * as adminUserService from '../services/adminUserService.js';
import type { UserRole } from '../types/auth.js';

export async function createWholesaler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const actorUserId = req.user!.id;
    const { email, password, fullName } = req.body as {
      email: string;
      password: string;
      fullName: string;
    };

    const user = await adminUserService.createWholesaler(actorUserId, {
      email,
      password,
      fullName,
    });

    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
}

export async function listUsers(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { role, isActive } = req.query as {
      role?: UserRole;
      isActive?: boolean;
    };

    const users = await adminUserService.listUsers({ role, isActive });
    res.status(200).json({ users });
  } catch (err) {
    next(err);
  }
}

export async function updateUserStatus(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const actorUserId = req.user!.id;
    const targetUserId = req.params.id as string;
    const { isActive } = req.body as { isActive: boolean };

    const user = await adminUserService.updateUserStatus(actorUserId, targetUserId, isActive);
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
}

export async function listAuditLogs(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = req.query as unknown as {
      actorUserId?: string;
      action?: string;
      page: number;
      limit: number;
    };
    const result = await adminUserService.listAuditLogs(query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
