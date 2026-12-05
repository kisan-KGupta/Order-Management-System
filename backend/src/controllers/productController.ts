import { catalogueFilters as readCatalogueFilters } from '../repositories/productRepository.js';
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

export async function listProducts(req: Request, res: Response, next: NextFunction): Promise<void> {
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

export async function adjustStock(req: Request, res: Response, next: NextFunction): Promise<void> {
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

export async function archived(req: Request, res: Response, next: NextFunction) {
  try {
    const { page, limit } = req.query as unknown as ListStockMovementsQuery;
    res.json(await productService.archivedProducts(req.user!.id, page, limit));
  } catch (error) {
    next(error);
  }
}
export async function activate(req: Request, res: Response, next: NextFunction) {
  try {
    await productService.activateProduct(req.user!.id, req.params.id as string);
    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
}

export async function catalogueFilters(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await readCatalogueFilters());
  } catch (error) {
    next(error);
  }
}

export async function listProductImages(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const images = await productService.listProductImages(req.params.id as string);
    res.status(200).json({ images });
  } catch (err) {
    next(err);
  }
}

export async function uploadProductImages(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const images = await productService.uploadProductImages(
      req.user!.id,
      req.params.id as string,
      files,
    );
    res.status(201).json({ images });
  } catch (err) {
    next(err);
  }
}

export async function setCoverProductImage(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const images = await productService.setCoverImage(
      req.user!.id,
      req.params.id as string,
      req.params.imageId as string,
    );
    res.status(200).json({ images });
  } catch (err) {
    next(err);
  }
}

export async function deleteProductImage(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const images = await productService.removeProductImage(
      req.user!.id,
      req.params.id as string,
      req.params.imageId as string,
    );
    res.status(200).json({ images });
  } catch (err) {
    next(err);
  }
}

export async function getProductMedia(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const filePath = await productService.getAuthorizedMediaPath(
      req.user!,
      req.params.storageKey as string,
    );
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(filePath, (err) => {
      if (err) next(err);
    });
  } catch (err) {
    next(err);
  }
}
