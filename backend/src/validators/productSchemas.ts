import { z } from 'zod';
import { normalizePositiveMoney } from '../utils/money.js';

const priceSchema = z
  .union([z.string(), z.number()])
  .refine(
    (value) => {
      try {
        normalizePositiveMoney(value);
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Price must be a positive decimal amount with at most 2 decimal places' },
  )
  .transform((value) => normalizePositiveMoney(value));

export const productIdParamsSchema = z.object({
  id: z.string().regex(/^[1-9]\d*$/, 'Product ID must be a positive integer'),
});

export const productImageParamsSchema = z.object({
  id: z.string().regex(/^[1-9]\d*$/, 'Product ID must be a positive integer'),
  imageId: z.string().regex(/^[1-9]\d*$/, 'Image ID must be a positive integer'),
});

export const mediaKeyParamsSchema = z.object({
  storageKey: z
    .string()
    .regex(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/,
      'Invalid image identifier',
    ),
});

export const createProductSchema = z
  .object({
    sku: z.string().trim().min(1, 'SKU is required').max(64, 'SKU must not exceed 64 characters'),
    name: z
      .string()
      .trim()
      .min(2, 'Product name must be at least 2 characters')
      .max(150, 'Product name must not exceed 150 characters'),
    description: z
      .string()
      .trim()
      .max(2000, 'Description must not exceed 2000 characters')
      .default(''),
    category: z
      .enum([
        'General',
        'Accessories',
        'Audio',
        'Computers',
        'Displays',
        'Networking',
        'Office',
        'Storage',
      ])
      .optional(),
    price: priceSchema,
    initialStock: z
      .number()
      .int('Initial stock must be an integer')
      .min(0, 'Initial stock cannot be negative'),
  })
  .strict();

export const updateProductSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Product name must be at least 2 characters')
      .max(150, 'Product name must not exceed 150 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .max(2000, 'Description must not exceed 2000 characters')
      .optional(),
    category: z
      .enum([
        'General',
        'Accessories',
        'Audio',
        'Computers',
        'Displays',
        'Networking',
        'Office',
        'Storage',
      ])
      .optional(),
    price: priceSchema.optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.category !== undefined ||
      data.name !== undefined ||
      data.description !== undefined ||
      data.price !== undefined,
    { message: 'At least one updatable field (name, description, price) must be provided' },
  );

export const adjustStockSchema = z
  .object({
    quantityDelta: z
      .number()
      .int('Quantity delta must be an integer')
      .refine((value) => value !== 0, 'Quantity delta cannot be zero'),
    reason: z
      .string()
      .trim()
      .min(2, 'Reason must be at least 2 characters')
      .max(500, 'Reason must not exceed 500 characters'),
  })
  .strict();

export const listProductsQuerySchema = z
  .object({
    wholesalerId: z
      .string()
      .regex(/^[1-9]\d*$/, 'wholesalerId must be a positive integer')
      .optional(),
    search: z.string().trim().max(100).optional(),
    category: z.string().trim().min(1).max(64).optional(),
    sort: z.enum(['listed', 'price-low', 'price-high', 'name']).optional(),
    inStock: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const listStockMovementsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
export type ListStockMovementsQuery = z.infer<typeof listStockMovementsQuerySchema>;
