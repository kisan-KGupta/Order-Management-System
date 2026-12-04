export interface Product {
  id: string;
  wholesalerId: string;
  wholesalerName?: string;
  sku: string;
  name: string;
  description: string;
  price: string;
  stockQuantity: number;
  createdAt: string;
  updatedAt: string;
}

export type StockMovementType =
  | 'INITIAL'
  | 'ADJUSTMENT'
  | 'ORDER_DEDUCTION'
  | 'ORDER_CANCELLATION';

export interface StockMovement {
  id: string;
  productId: string;
  orderId: string | null;
  actorUserId: string;
  movementType: StockMovementType;
  quantityDelta: number;
  balanceAfter: number;
  reason: string;
  createdAt: string;
}
