export interface ProductImageRecord {
  id: string;
  productId: string;
  url: string;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  isCover: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface Product {
  category?: string;
  imageKey?: string | null;
  coverImageUrl?: string | null;
  images?: ProductImageRecord[];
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

export type StockMovementType = 'INITIAL' | 'ADJUSTMENT' | 'ORDER_DEDUCTION' | 'ORDER_CANCELLATION';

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
