export type UserRole = 'ADMIN' | 'WHOLESALER' | 'CUSTOMER';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt?: string;
}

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

export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export interface OrderItem {
  name?: string;
  sku?: string;
  imageKey?: string | null;
  coverImageUrl?: string | null;
  id: string;
  orderId: string;
  productId: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
}

export interface CustomerSummary {
  id: string;
  fullName: string;
  email: string;
}

export interface Order {
  id: string;
  customerId: string;
  wholesalerId: string;
  wholesalerName?: string;
  status: OrderStatus;
  totalAmount: string;
  idempotencyKey: string | null;
  createdAt: string;
  updatedAt: string;
  items?: OrderItem[];
  customer?: CustomerSummary;
}

export interface OrderStatusHistoryEntry {
  id: string;
  orderId: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedByUserId: string;
  note: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ErrorDetail {
  field?: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: ErrorDetail[];
  };
}
