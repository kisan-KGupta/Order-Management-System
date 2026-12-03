import { z } from 'zod';

export const createWholesalerSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email('Invalid email address')
      .max(255)
      .transform((value) => value.toLowerCase()),
    password: z
      .string()
      .min(12, 'Password must be at least 12 characters')
      .max(128, 'Password must not exceed 128 characters'),
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(120, 'Full name must not exceed 120 characters'),
  })
  .strict();

export const listUsersQuerySchema = z
  .object({
    role: z.enum(['ADMIN', 'WHOLESALER', 'CUSTOMER']).optional(),
    isActive: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
  })
  .strict();

export const userIdParamsSchema = z.object({
  id: z.string().regex(/^[1-9]\d*$/, 'User ID must be a positive integer'),
});

export const updateUserStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const listAuditLogsQuerySchema = z
  .object({
    actorUserId: z
      .string()
      .regex(/^[1-9]\d*$/, 'actorUserId must be a positive integer')
      .optional(),
    action: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
