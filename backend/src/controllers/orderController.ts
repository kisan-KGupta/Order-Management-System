import type { NextFunction, Request, Response } from 'express';
import * as orderService from '../services/orderService.js';
import {
  idempotencyKeyHeaderSchema,
  type CancelOrderInput,
  type CreateOrderInput,
  type ListOrdersQuery,
  type UpdateOrderStatusInput,
} from '../validators/orderSchemas.js';

export async function createOrder(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const customerId = req.user!.id;
    const rawKey = req.header('idempotency-key');
    const idempotencyKey =
      rawKey !== undefined ? idempotencyKeyHeaderSchema.parse(rawKey) : null;

    const input = req.body as CreateOrderInput;
    const result = await orderService.placeOrder(customerId, input, idempotencyKey);

    res.status(result.idempotentReplay ? 200 : 201).json({ order: result.order });
  } catch (err) {
    next(err);
  }
}

export async function listOrders(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = req.query as unknown as ListOrdersQuery;
    const result = await orderService.listOrders(req.user!, query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getOrderById(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await orderService.getOrderById(req.user!, req.params.id as string);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function updateOrderStatus(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = req.body as UpdateOrderStatusInput;
    const order = await orderService.updateOrderStatus(
      req.user!.id,
      req.params.id as string,
      input,
    );
    res.status(200).json({ order });
  } catch (err) {
    next(err);
  }
}

export async function cancelOrder(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = req.body as CancelOrderInput;
    const order = await orderService.cancelOrder(
      req.user!,
      req.params.id as string,
      input.reason,
    );
    res.status(200).json({ order });
  } catch (err) {
    next(err);
  }
}

export async function listWholesalerCustomers(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const customers = await orderService.listWholesalerCustomers(req.user!.id);
    res.status(200).json({ customers });
  } catch (err) {
    next(err);
  }
}
