import { pool } from '../config/database.js';
import * as auditLogRepository from '../repositories/auditLogRepository.js';
import * as orderRepository from '../repositories/orderRepository.js';
import * as productRepository from '../repositories/productRepository.js';
import * as stockMovementRepository from '../repositories/stockMovementRepository.js';
import type { PublicUser } from '../types/auth.js';
import type {
  Order,
  OrderCustomerSummary,
  OrderStatus,
  OrderStatusHistoryEntry,
} from '../types/order.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { formatCentsToMoney, parseMoneyToCents } from '../utils/money.js';
import type {
  CreateOrderInput,
  ListOrdersQuery,
  UpdateOrderStatusInput,
} from '../validators/orderSchemas.js';

interface NormalizedOrderItem {
  productId: string;
  quantity: number;
}

const ALLOWED_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['CONFIRMED'],
  CONFIRMED: ['SHIPPED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

function normalizeOrderItems(items: CreateOrderInput['items']): NormalizedOrderItem[] {
  const aggregated = new Map<string, number>();

  for (const item of items) {
    const existingQty = aggregated.get(item.productId) ?? 0;
    aggregated.set(item.productId, existingQty + item.quantity);
  }

  return Array.from(aggregated.entries())
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((a, b) => (BigInt(a.productId) < BigInt(b.productId) ? -1 : 1));
}

function isEquivalentPayload(existing: Order, incoming: NormalizedOrderItem[]): boolean {
  const existingItems = [...(existing.items ?? [])].sort((a, b) =>
    BigInt(a.productId) < BigInt(b.productId) ? -1 : 1,
  );

  if (existingItems.length !== incoming.length) {
    return false;
  }

  return existingItems.every((item, idx) => {
    const target = incoming[idx];
    return (
      target !== undefined &&
      item.productId === target.productId &&
      item.quantity === target.quantity
    );
  });
}

function isPgErrorWithCode(
  err: unknown,
  code: string,
): err is { code: string; constraint?: string } {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === code;
}

export async function placeOrder(
  customerId: string,
  input: CreateOrderInput,
  idempotencyKey: string | null,
): Promise<{ order: Order; idempotentReplay: boolean }> {
  const normalizedItems = normalizeOrderItems(input.items);
  const productIds = normalizedItems.map((item) => item.productId);

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    if (idempotencyKey !== null) {
      const existing = await orderRepository.findOrderByCustomerAndIdempotencyKey(
        customerId,
        idempotencyKey,
        client,
      );
      if (existing) {
        if (!isEquivalentPayload(existing, normalizedItems)) {
          throw new ConflictError('Idempotency key already used with a different order payload');
        }
        await client.query('COMMIT');
        return { order: existing, idempotentReplay: true };
      }
    }

    // Lock requested products in ascending ID order to prevent multi-item deadlocks.
    const lockedProducts = await productRepository.lockProductsByIdsForUpdate(productIds, client);
    if (lockedProducts.length !== normalizedItems.length) {
      throw new NotFoundError('One or more requested products were not found');
    }

    const productById = new Map(lockedProducts.map((p) => [p.id, p]));
    const wholesalerIds = new Set<string>();
    let totalAmountCents = 0n;

    const computedItems: Array<{
      productId: string;
      quantity: number;
      unitPrice: string;
      lineTotal: string;
    }> = [];

    for (const item of normalizedItems) {
      const product = productById.get(item.productId);
      if (!product || product.isDeleted || !product.wholesalerIsActive) {
        throw new NotFoundError(`Product ${item.productId} is not available`);
      }

      wholesalerIds.add(product.wholesalerId);
      if (wholesalerIds.size > 1) {
        throw new BadRequestError('All items in an order must belong to the same wholesaler');
      }

      if (product.stockQuantity < item.quantity) {
        throw new ConflictError(`Insufficient stock for product ${product.sku}`);
      }

      const unitPriceCents = parseMoneyToCents(product.price);
      const lineTotalCents = unitPriceCents * BigInt(item.quantity);
      totalAmountCents += lineTotalCents;

      computedItems.push({
        productId: product.id,
        quantity: item.quantity,
        unitPrice: formatCentsToMoney(unitPriceCents),
        lineTotal: formatCentsToMoney(lineTotalCents),
      });
    }

    const wholesalerId = lockedProducts[0]!.wholesalerId;
    const totalAmount = formatCentsToMoney(totalAmountCents);

    const order = await orderRepository.createOrder(
      {
        customerId,
        wholesalerId,
        totalAmount,
        idempotencyKey,
      },
      client,
    );

    const createdItems = await orderRepository.createOrderItems(order.id, computedItems, client);

    for (const item of normalizedItems) {
      const updatedProduct = await productRepository.deductActiveProductStock(
        item.productId,
        item.quantity,
        client,
      );
      if (!updatedProduct) {
        throw new ConflictError(`Insufficient stock for product ${item.productId}`);
      }

      await stockMovementRepository.createStockMovement(
        {
          productId: item.productId,
          orderId: order.id,
          actorUserId: customerId,
          movementType: 'ORDER_DEDUCTION',
          quantityDelta: -item.quantity,
          balanceAfter: updatedProduct.stockQuantity,
          reason: `Order #${order.id} placed`,
        },
        client,
      );
    }

    await orderRepository.insertOrderStatusHistory(
      {
        orderId: order.id,
        fromStatus: null,
        toStatus: 'PENDING',
        changedByUserId: customerId,
        note: 'Order placed',
      },
      client,
    );

    await auditLogRepository.createAuditLog(
      {
        actorUserId: customerId,
        action: 'ORDER_CREATED',
        entityType: 'order',
        entityId: order.id,
        metadata: {
          wholesalerId,
          totalAmount,
          itemCount: createdItems.length,
        },
      },
      client,
    );

    await client.query('COMMIT');
    return {
      order: {
        ...order,
        items: createdItems,
      },
      idempotentReplay: false,
    };
  } catch (err) {
    await client.query('ROLLBACK');

    // Race-safe idempotency: if a concurrent request inserted the same (customer_id, idempotency_key)
    // first, read the committed order outside the aborted transaction.
    if (
      idempotencyKey !== null &&
      isPgErrorWithCode(err, '23505') &&
      err.constraint === 'uq_orders_customer_idempotency'
    ) {
      const existing = await orderRepository.findOrderByCustomerAndIdempotencyKey(
        customerId,
        idempotencyKey,
      );
      if (existing) {
        if (!isEquivalentPayload(existing, normalizedItems)) {
          throw new ConflictError('Idempotency key already used with a different order payload');
        }
        return { order: existing, idempotentReplay: true };
      }
    }

    if (isPgErrorWithCode(err, '40P01') || isPgErrorWithCode(err, '40001')) {
      throw new ConflictError('Concurrent transaction conflict, please retry your request');
    }

    throw err;
  } finally {
    client.release();
  }
}

export async function listOrders(
  actor: PublicUser,
  query: ListOrdersQuery,
): Promise<{ items: Order[]; page: number; limit: number; total: number }> {
  const filters: {
    customerId?: string;
    wholesalerId?: string;
    orderId?: string;
    status?: OrderStatus;
    page: number;
    limit: number;
  } = {
    orderId: query.orderId,
    status: query.status,
    page: query.page,
    limit: query.limit,
  };

  let includeCustomerInfo = false;

  if (actor.role === 'CUSTOMER') {
    filters.customerId = actor.id;
  } else if (actor.role === 'WHOLESALER') {
    filters.wholesalerId = actor.id;
    includeCustomerInfo = true;
  } else {
    filters.customerId = query.customerId;
    filters.wholesalerId = query.wholesalerId;
    includeCustomerInfo = true;
  }

  const { items, total } = await orderRepository.listOrders(filters, includeCustomerInfo);
  return {
    items,
    page: query.page,
    limit: query.limit,
    total,
  };
}

export async function getOrderById(
  actor: PublicUser,
  orderId: string,
): Promise<{ order: Order; statusHistory: OrderStatusHistoryEntry[] }> {
  const includeCustomerInfo = actor.role === 'WHOLESALER' || actor.role === 'ADMIN';
  const order = await orderRepository.findOrderById(orderId, includeCustomerInfo);
  if (!order) {
    throw new NotFoundError('Order not found');
  }

  const isAuthorized =
    actor.role === 'ADMIN' ||
    (actor.role === 'CUSTOMER' && order.customerId === actor.id) ||
    (actor.role === 'WHOLESALER' && order.wholesalerId === actor.id);

  if (!isAuthorized) {
    throw new ForbiddenError('You do not have permission to view this order');
  }

  const statusHistory = await orderRepository.listOrderStatusHistory(orderId);
  return { order, statusHistory };
}

export async function updateOrderStatus(
  wholesalerId: string,
  orderId: string,
  input: UpdateOrderStatusInput,
): Promise<Order> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const lockedOrder = await orderRepository.findOrderForUpdate(orderId, client);
    if (!lockedOrder) {
      throw new NotFoundError('Order not found');
    }

    if (lockedOrder.wholesalerId !== wholesalerId) {
      throw new ForbiddenError('You do not have permission to update this order');
    }

    const allowedNext = ALLOWED_STATUS_TRANSITIONS[lockedOrder.status];
    if (!allowedNext.includes(input.status)) {
      throw new ConflictError(
        `Invalid order status transition from ${lockedOrder.status} to ${input.status}`,
      );
    }

    const updatedOrder = await orderRepository.updateOrderStatus(orderId, input.status, client);
    if (!updatedOrder) {
      throw new NotFoundError('Order not found');
    }

    await orderRepository.insertOrderStatusHistory(
      {
        orderId,
        fromStatus: lockedOrder.status,
        toStatus: input.status,
        changedByUserId: wholesalerId,
        note: input.note,
      },
      client,
    );

    await auditLogRepository.createAuditLog(
      {
        actorUserId: wholesalerId,
        action: 'ORDER_STATUS_UPDATED',
        entityType: 'order',
        entityId: orderId,
        metadata: {
          fromStatus: lockedOrder.status,
          toStatus: input.status,
          note: input.note,
        },
      },
      client,
    );

    await client.query('COMMIT');
    const items = await orderRepository.findOrderItemsByOrderId(orderId);
    return { ...updatedOrder, items };
  } catch (err) {
    await client.query('ROLLBACK');
    if (isPgErrorWithCode(err, '40P01') || isPgErrorWithCode(err, '40001')) {
      throw new ConflictError('Concurrent transaction conflict, please retry your request');
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function cancelOrder(
  actor: PublicUser,
  orderId: string,
  reason: string,
): Promise<Order> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Lock the order row first so concurrent cancel or ship requests serialize safely.
    const lockedOrder = await orderRepository.findOrderForUpdate(orderId, client);
    if (!lockedOrder) {
      throw new NotFoundError('Order not found');
    }

    const isAuthorized =
      actor.role === 'ADMIN' ||
      (actor.role === 'CUSTOMER' && lockedOrder.customerId === actor.id) ||
      (actor.role === 'WHOLESALER' && lockedOrder.wholesalerId === actor.id);

    if (!isAuthorized) {
      throw new ForbiddenError('You do not have permission to cancel this order');
    }

    if (lockedOrder.status !== 'PENDING' && lockedOrder.status !== 'CONFIRMED') {
      throw new ConflictError(`Order cannot be cancelled when status is ${lockedOrder.status}`);
    }

    const orderItems = await orderRepository.findOrderItemsByOrderId(orderId, client);
    const productIds = orderItems.map((item) => item.productId);

    // Lock products in ascending ID order before restoring stock.
    await productRepository.lockProductsByIdsForUpdate(productIds, client);

    for (const item of orderItems) {
      const restored = await productRepository.restoreProductStock(
        item.productId,
        item.quantity,
        client,
      );
      if (!restored) {
        throw new NotFoundError(`Product ${item.productId} not found`);
      }

      await stockMovementRepository.createStockMovement(
        {
          productId: item.productId,
          orderId,
          actorUserId: actor.id,
          movementType: 'ORDER_CANCELLATION',
          quantityDelta: item.quantity,
          balanceAfter: restored.stockQuantity,
          reason: reason || `Order #${orderId} cancelled`,
        },
        client,
      );
    }

    const cancelledOrder = await orderRepository.updateOrderStatus(orderId, 'CANCELLED', client);
    if (!cancelledOrder) {
      throw new NotFoundError('Order not found');
    }

    await orderRepository.insertOrderStatusHistory(
      {
        orderId,
        fromStatus: lockedOrder.status,
        toStatus: 'CANCELLED',
        changedByUserId: actor.id,
        note: reason || 'Order cancelled',
      },
      client,
    );

    await auditLogRepository.createAuditLog(
      {
        actorUserId: actor.id,
        action: 'ORDER_CANCELLED',
        entityType: 'order',
        entityId: orderId,
        metadata: {
          previousStatus: lockedOrder.status,
          reason,
        },
      },
      client,
    );

    await client.query('COMMIT');
    return { ...cancelledOrder, items: orderItems };
  } catch (err) {
    await client.query('ROLLBACK');
    if (isPgErrorWithCode(err, '40P01') || isPgErrorWithCode(err, '40001')) {
      throw new ConflictError('Concurrent transaction conflict, please retry your request');
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function listWholesalerCustomers(
  wholesalerId: string,
): Promise<OrderCustomerSummary[]> {
  return orderRepository.listWholesalerCustomers(wholesalerId);
}
