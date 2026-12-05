import { z } from 'zod';

export const orderIdParamsSchema = z.object({
  id: z.string().regex(/^[1-9]\d*$/, 'Order ID must be a positive integer'),
});

export const createOrderSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            productId: z.string().regex(/^[1-9]\d*$/, 'Product ID must be a positive integer'),
            quantity: z
              .number()
              .int('Quantity must be an integer')
              .min(1, 'Quantity must be at least 1')
              .max(100_000, 'Quantity exceeds maximum per line item'),
          })
          .strict(),
      )
      .min(1, 'Order must contain at least one item')
      .max(100, 'Order cannot contain more than 100 line items'),
  })
  .strict();

export const idempotencyKeyHeaderSchema = z
  .string()
  .trim()
  .min(1, 'Idempotency-Key header cannot be empty')
  .max(128, 'Idempotency-Key header must not exceed 128 characters');

export const listOrdersQuerySchema = z
  .object({
    orderId: z
      .string()
      .regex(/^[1-9]\d*$/)
      .optional(),
    status: z.enum(['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED']).optional(),
    wholesalerId: z
      .string()
      .regex(/^[1-9]\d*$/, 'wholesalerId must be a positive integer')
      .optional(),
    customerId: z
      .string()
      .regex(/^[1-9]\d*$/, 'customerId must be a positive integer')
      .optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const updateOrderStatusSchema = z
  .object({
    status: z.enum(['CONFIRMED', 'SHIPPED', 'DELIVERED']),
    note: z.string().trim().max(500, 'Note must not exceed 500 characters').default(''),
  })
  .strict();

export const cancelOrderSchema = z
  .object({
    reason: z.string().trim().max(500, 'Reason must not exceed 500 characters').default(''),
  })
  .strict();

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;
