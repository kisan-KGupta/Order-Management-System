import { z } from 'zod';

export const registerSchema = z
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

export const loginSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email('Invalid email address')
      .max(255)
      .transform((value) => value.toLowerCase()),
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export const profileSchema = registerSchema.pick({ fullName: true });
export const passwordSchema = z
  .object({
    currentPassword: loginSchema.shape.password,
    newPassword: registerSchema.shape.password,
    confirmation: registerSchema.shape.password,
  })
  .strict()
  .refine((data) => data.newPassword === data.confirmation, {
    message: 'Passwords must match',
    path: ['confirmation'],
  });
