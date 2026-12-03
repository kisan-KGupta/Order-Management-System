import type { NextFunction, Request, Response } from 'express';
import * as productService from '../services/productService.js';
import type {
  AdjustStockInput,
  CreateProductInput,
  ListProductsQuery,
  ListStockMovementsQuery,
  UpdateProductInput,
} from '../validators/productSchemas.js';

export async function createProduct(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const wholesalerId = req.user!.id;
    const input = req.body as CreateProductInput;
    const product = await productService.createProduct(wholesalerId, input);
    res.status(201).json({ product });
  } catch (err) {
    next(err);
  }
}

export async function listProducts(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = req.query as unknown as ListProductsQuery;
    const result = await productService.listProducts(query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getProductById(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const product = await productService.getProductById(req.params.id as string);
    res.status(200).json({ product });
  } catch (err) {
    next(err);
  }
}

export async function updateProduct(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const wholesalerId = req.user!.id;
    const productId = req.params.id as string;
    const input = req.body as UpdateProductInput;
    const product = await productService.updateProduct(wholesalerId, productId, input);
    res.status(200).json({ product });
  } catch (err) {
    next(err);
  }
}

export async function deactivateProduct(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const wholesalerId = req.user!.id;
    const productId = req.params.id as string;
    await productService.deactivateProduct(wholesalerId, productId);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

export async function adjustStock(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const wholesalerId = req.user!.id;
    const productId = req.params.id as string;
    const input = req.body as AdjustStockInput;
    const result = await productService.adjustStock(wholesalerId, productId, input);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function listStockMovements(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const actor = req.user!;
    const productId = req.params.id as string;
    const query = req.query as unknown as ListStockMovementsQuery;
    const result = await productService.listStockMovements(actor, productId, query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
