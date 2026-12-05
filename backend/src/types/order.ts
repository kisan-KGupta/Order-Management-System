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

export interface OrderCustomerSummary {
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
  customer?: OrderCustomerSummary;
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
