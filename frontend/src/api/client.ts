import type {
  ApiErrorBody,
  AuditLogRecord,
  CustomerSummary,
  ErrorDetail,
  Order,
  OrderStatus,
  OrderStatusHistoryEntry,
  Product,
  ProductImageRecord,
  StockMovement,
  User,
  UserRole,
} from '../types/api.ts';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: ErrorDetail[];

  constructor(status: number, code: string, message: string, details?: ErrorDetail[]) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let csrfToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

export function setOnUnauthorized(callback: (() => void) | null): void {
  onUnauthorizedCallback = callback;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuthRedirect?: boolean } = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers = new Headers(options.headers);

  if (
    options.body !== undefined &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }

  const response = await fetch(path, {
    ...options,
    method,
    headers,
    credentials: 'include',
  });

  if (response.status === 204) {
    return undefined as T;
  }

  let body: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    body = await response.json();
  }

  if (!response.ok) {
    if (response.status === 401 && !options.skipAuthRedirect) {
      csrfToken = null;
      onUnauthorizedCallback?.();
    }

    const errPayload = body as Partial<ApiErrorBody> | null;
    const code = errPayload?.error?.code ?? 'HTTP_ERROR';
    const message = errPayload?.error?.message ?? `Request failed with status ${response.status}`;
    const details = errPayload?.error?.details;
    throw new ApiError(response.status, code, message, details);
  }

  return body as T;
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      sp.set(key, String(value));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export interface AccountSummary {
  orders: {
    count: number;
    pending: number;
    confirmed: number;
    shipped: number;
    delivered: number;
    cancelled: number;
    value: string;
  };
  activity: { day: string; count: number }[];
  stock: { products: number; units: string } | null;
  recent: { action: string; date: string }[];
}
export const authApi = {
  summary: () => apiFetch<AccountSummary>('/api/auth/summary'),
  async updateProfile(fullName: string): Promise<User> {
    const res = await apiFetch<{ user: User }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ fullName }),
    });
    return res.user;
  },
  async changePassword(currentPassword: string, newPassword: string, confirmation: string) {
    await apiFetch<void>('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword, confirmation }),
    });
    csrfToken = null;
  },
  async register(input: { email: string; password: string; fullName: string }): Promise<User> {
    const res = await apiFetch<{ user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
      skipAuthRedirect: true,
    });
    return res.user;
  },

  async login(input: { email: string; password: string }): Promise<User> {
    const res = await apiFetch<{ user: User; csrfToken: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
      skipAuthRedirect: true,
    });
    csrfToken = res.csrfToken;
    return res.user;
  },

  async logout(): Promise<void> {
    await apiFetch<void>('/api/auth/logout', { method: 'POST' });
    csrfToken = null;
  },

  async me(): Promise<User | null> {
    try {
      const res = await apiFetch<{ user: User; csrfToken: string }>('/api/auth/me', {
        skipAuthRedirect: true,
      });
      csrfToken = res.csrfToken;
      return res.user;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        csrfToken = null;
        return null;
      }
      throw err;
    }
  },
};

export const adminApi = {
  async listUsers(filters: { role?: UserRole; isActive?: boolean } = {}): Promise<User[]> {
    const q = buildQuery(filters);
    const res = await apiFetch<{ users: User[] }>(`/api/admin/users${q}`);
    return res.users;
  },

  async createWholesaler(input: {
    email: string;
    password: string;
    fullName: string;
  }): Promise<User> {
    const res = await apiFetch<{ user: User }>('/api/admin/wholesalers', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.user;
  },

  async updateUserStatus(userId: string, isActive: boolean): Promise<User> {
    const res = await apiFetch<{ user: User }>(`/api/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
    return res.user;
  },

  async listAuditLogs(
    filters: { actorUserId?: string; action?: string; page?: number; limit?: number } = {},
  ): Promise<{ items: AuditLogRecord[]; page: number; limit: number; total: number }> {
    const q = buildQuery(filters);
    return apiFetch(`/api/admin/audit-logs${q}`);
  },
};

export const productsApi = {
  filters: () =>
    apiFetch<{ suppliers: Record<string, string>; categories: string[] }>('/api/products/filters'),
  archived: (page: number) =>
    apiFetch<{ items: Product[]; total: number }>(
      '/api/products/archived' + buildQuery({ page, limit: 12 }),
    ),
  activate: (id: string) => apiFetch<void>('/api/products/' + id + '/activate', { method: 'POST' }),
  async list(
    filters: {
      wholesalerId?: string;
      search?: string;
      inStock?: boolean;
      category?: string;
      sort?: string;
      page?: number;
      limit?: number;
    } = {},
  ): Promise<{ items: Product[]; page: number; limit: number; total: number }> {
    const q = buildQuery(filters);
    return apiFetch(`/api/products${q}`);
  },

  async create(input: {
    sku: string;
    name: string;
    description: string;
    price: string;
    initialStock: number;
    category?: string;
  }): Promise<Product> {
    const res = await apiFetch<{ product: Product }>('/api/products', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.product;
  },

  async update(
    productId: string,
    input: { name?: string; description?: string; price?: string; category?: string },
  ): Promise<Product> {
    const res = await apiFetch<{ product: Product }>(`/api/products/${productId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return res.product;
  },

  async deactivate(productId: string): Promise<void> {
    return apiFetch<void>(`/api/products/${productId}`, {
      method: 'DELETE',
    });
  },

  async adjustStock(
    productId: string,
    input: { quantityDelta: number; reason: string },
  ): Promise<{ product: Product; movement: StockMovement }> {
    return apiFetch(`/api/products/${productId}/stock-adjustments`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async listStockMovements(
    productId: string,
    page = 1,
    limit = 20,
  ): Promise<{ items: StockMovement[]; page: number; limit: number; total: number }> {
    return apiFetch(`/api/products/${productId}/stock-movements${buildQuery({ page, limit })}`);
  },

  async getById(productId: string): Promise<Product> {
    const res = await apiFetch<{ product: Product }>(`/api/products/${productId}`);
    return res.product;
  },

  async uploadImages(productId: string, files: File[]): Promise<ProductImageRecord[]> {
    const form = new FormData();
    for (const file of files) {
      form.append('images', file);
    }
    const res = await apiFetch<{ images: ProductImageRecord[] }>(
      `/api/products/${productId}/images`,
      {
        method: 'POST',
        body: form,
      },
    );
    return res.images;
  },

  async setCoverImage(productId: string, imageId: string): Promise<ProductImageRecord[]> {
    const res = await apiFetch<{ images: ProductImageRecord[] }>(
      `/api/products/${productId}/images/${imageId}/cover`,
      { method: 'PATCH' },
    );
    return res.images;
  },

  async deleteImage(productId: string, imageId: string): Promise<ProductImageRecord[]> {
    const res = await apiFetch<{ images: ProductImageRecord[] }>(
      `/api/products/${productId}/images/${imageId}`,
      { method: 'DELETE' },
    );
    return res.images;
  },
};

export const ordersApi = {
  async placeOrder(
    items: Array<{ productId: string; quantity: number }>,
    idempotencyKey: string,
  ): Promise<Order> {
    const res = await apiFetch<{ order: Order }>('/api/orders', {
      method: 'POST',
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({ items }),
    });
    return res.order;
  },

  async list(
    filters: { orderId?: string; status?: OrderStatus; page?: number; limit?: number } = {},
  ): Promise<{ items: Order[]; page: number; limit: number; total: number }> {
    const q = buildQuery(filters);
    return apiFetch(`/api/orders${q}`);
  },

  async getById(
    orderId: string,
  ): Promise<{ order: Order; statusHistory: OrderStatusHistoryEntry[] }> {
    return apiFetch(`/api/orders/${orderId}`);
  },

  async updateStatus(
    orderId: string,
    status: 'CONFIRMED' | 'SHIPPED' | 'DELIVERED',
    note = '',
  ): Promise<Order> {
    const res = await apiFetch<{ order: Order }>(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    });
    return res.order;
  },

  async cancel(orderId: string, reason = ''): Promise<Order> {
    const res = await apiFetch<{ order: Order }>(`/api/orders/${orderId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    return res.order;
  },
};

export const wholesalerApi = {
  async listCustomers(): Promise<CustomerSummary[]> {
    const res = await apiFetch<{ customers: CustomerSummary[] }>('/api/wholesaler/customers');
    return res.customers;
  },
};

export function formatApiError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.details && err.details.length > 0) {
      const detailText = err.details
        .map((d) => (d.field ? `${d.field}: ${d.message}` : d.message))
        .join('; ');
      return `${err.message} (${detailText})`;
    }
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'An unexpected error occurred';
}
