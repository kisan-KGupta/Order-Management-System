import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError, formatApiError, ordersApi, productsApi } from '../api/client.ts';
import type { Order, OrderStatusHistoryEntry, Product } from '../types/api.ts';
import { OrderDetailPanel } from './OrderDetailPanel.tsx';

interface CartEntry {
  product: Product;
  quantity: number;
}

function toCents(price: string): number {
  const [whole = '0', frac = ''] = price.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

function formatCents(cents: number): string {
  const whole = Math.floor(cents / 100);
  const frac = String(cents % 100).padStart(2, '0');
  return `${whole}.${frac}`;
}

export function CustomerDashboard() {
  const [tab, setTab] = useState<'catalogue' | 'orders'>('catalogue');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Catalogue
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalProducts, setTotalProducts] = useState(0);
  const limit = 12;

  // Cart & Idempotency
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());
  const [placingOrder, setPlacingOrder] = useState(false);

  // Orders
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<{
    order: Order;
    statusHistory: OrderStatusHistoryEntry[];
  } | null>(null);

  const loadProducts = useCallback(async () => {
    setProductsLoading(true);
    try {
      const res = await productsApi.list({
        ...(search.trim() ? { search: search.trim() } : {}),
        page,
        limit,
      });
      setProducts(res.items);
      setTotalProducts(res.total);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setProductsLoading(false);
    }
  }, [search, page]);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    try {
      const res = await ordersApi.list({ page: 1, limit: 50 });
      setOrders(res.items);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'catalogue') {
      void loadProducts();
    } else {
      void loadOrders();
    }
  }, [tab, loadProducts, loadOrders]);

  function addToCart(product: Product) {
    setError(null);
    setNotice(null);

    if (product.stockQuantity <= 0) {
      setError(`${product.name} is currently out of stock.`);
      return;
    }

    if (cart.length > 0 && cart[0]!.product.wholesalerId !== product.wholesalerId) {
      setError(
        'Orders must contain products from a single wholesaler. Clear your cart or place the current order first.',
      );
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, product, quantity: Math.min(item.quantity + 1, product.stockQuantity) }
            : item,
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    // Rotate idempotency key because cart contents changed.
    setIdempotencyKey(crypto.randomUUID());
  }

  function updateCartQty(productId: string, quantity: number) {
    setError(null);
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }
    setCart((prev) =>
      prev.map((item) => (item.product.id === productId ? { ...item, quantity } : item)),
    );
    setIdempotencyKey(crypto.randomUUID());
  }

  function removeFromCart(productId: string) {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
    setIdempotencyKey(crypto.randomUUID());
  }

  async function handlePlaceOrder() {
    if (cart.length === 0) return;
    setError(null);
    setNotice(null);
    setPlacingOrder(true);

    try {
      // Preserve the current idempotencyKey across retries for the same cart payload.
      const order = await ordersApi.placeOrder(
        cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
        idempotencyKey,
      );
      setCart([]);
      setIdempotencyKey(crypto.randomUUID());
      setNotice(`Order #${order.id} placed successfully (Total: $${order.totalAmount}).`);
      await loadProducts();
    } catch (err) {
      setError(formatApiError(err));
      if (err instanceof ApiError && err.status === 409) {
        // Refresh inventory immediately so the customer sees updated stock after a conflict.
        await loadProducts();
      }
    } finally {
      setPlacingOrder(false);
    }
  }

  async function handleViewOrder(orderId: string) {
    setError(null);
    try {
      const detail = await ordersApi.getById(orderId);
      setSelectedOrder(detail);
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function handleCancelOrder(orderId: string) {
    setError(null);
    setNotice(null);
    try {
      await ordersApi.cancel(orderId, 'Cancelled by customer');
      setNotice(`Order #${orderId} cancelled.`);
      await loadOrders();
      if (selectedOrder?.order.id === orderId) {
        const detail = await ordersApi.getById(orderId);
        setSelectedOrder(detail);
      }
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    setPage(1);
    void loadProducts();
  }

  const cartTotalCents = cart.reduce(
    (sum, item) => sum + toCents(item.product.price) * item.quantity,
    0,
  );
  const totalPages = Math.max(1, Math.ceil(totalProducts / limit));

  return (
    <div>
      <div className="tabs" role="tablist" aria-label="Customer sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'catalogue'}
          className={`tab-btn ${tab === 'catalogue' ? 'active' : ''}`}
          onClick={() => setTab('catalogue')}
        >
          Product Catalogue ({cart.reduce((sum, i) => sum + i.quantity, 0)} in cart)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'orders'}
          className={`tab-btn ${tab === 'orders' ? 'active' : ''}`}
          onClick={() => setTab('orders')}
        >
          My Orders
        </button>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}

      {tab === 'catalogue' && (
        <div className="split-grid">
          <section className="card">
            <div className="btn-row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <h2 style={{ margin: 0 }}>Active Products</h2>
              <form onSubmit={handleSearchSubmit} className="btn-row">
                <input
                  type="search"
                  aria-label="Search products"
                  placeholder="Search name or SKU..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
                <button type="submit" className="btn btn-sm">
                  Search
                </button>
              </form>
            </div>

            {productsLoading ? (
              <p className="muted">Loading catalogue...</p>
            ) : products.length === 0 ? (
              <p className="muted">No active products found.</p>
            ) : (
              <>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>SKU</th>
                        <th>Product</th>
                        <th>Wholesaler</th>
                        <th>Price</th>
                        <th>Available</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {products.map((p) => (
                        <tr key={p.id}>
                          <td>{p.sku}</td>
                          <td>
                            <strong>{p.name}</strong>
                            {p.description ? <div className="muted">{p.description}</div> : null}
                          </td>
                          <td>#{p.wholesalerId}</td>
                          <td>${p.price}</td>
                          <td>
                            <span
                              className={`badge ${p.stockQuantity > 0 ? 'badge-success' : 'badge-danger'}`}
                            >
                              {p.stockQuantity}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={p.stockQuantity <= 0}
                              onClick={() => addToCart(p)}
                            >
                              Add
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="btn-row" style={{ justifyContent: 'space-between', marginTop: '0.9rem' }}>
                  <span className="muted">
                    Page {page} of {totalPages} ({totalProducts} items)
                  </span>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>

          <aside className="card" aria-label="Shopping Cart">
            <h2>Shopping Cart</h2>
            {cart.length === 0 ? (
              <p className="muted">Your cart is empty. Add items from the catalogue.</p>
            ) : (
              <>
                <p className="muted">Wholesaler #{cart[0]!.product.wholesalerId}</p>
                <div className="form-stack">
                  {cart.map((item) => (
                    <div
                      key={item.product.id}
                      style={{
                        borderBottom: '1px solid #e2e8f0',
                        paddingBottom: '0.6rem',
                      }}
                    >
                      <div className="btn-row" style={{ justifyContent: 'space-between' }}>
                        <strong>{item.product.name}</strong>
                        <span>${item.product.price}</span>
                      </div>
                      <div className="btn-row" style={{ marginTop: '0.4rem' }}>
                        <label htmlFor={`qty-${item.product.id}`} className="muted">
                          Qty:
                        </label>
                        <input
                          id={`qty-${item.product.id}`}
                          type="number"
                          min={1}
                          max={Math.max(1, item.product.stockQuantity)}
                          value={item.quantity}
                          onChange={(e) => updateCartQty(item.product.id, Number(e.target.value))}
                          style={{ width: 72 }}
                        />
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => removeFromCart(item.product.id)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <p style={{ marginTop: '1rem' }}>
                  Estimated Total: <strong>${formatCents(cartTotalCents)}</strong>
                </p>
                <p className="muted" style={{ fontSize: '0.75rem' }}>
                  Idempotency Key: <code>{idempotencyKey}</code>
                </p>

                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={placingOrder}
                    onClick={() => void handlePlaceOrder()}
                  >
                    {placingOrder ? 'Placing Order...' : 'Place Order'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={placingOrder}
                    onClick={() => {
                      setCart([]);
                      setIdempotencyKey(crypto.randomUUID());
                    }}
                  >
                    Clear
                  </button>
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {tab === 'orders' && (
        <>
          {selectedOrder && (
            <OrderDetailPanel
              order={selectedOrder.order}
              statusHistory={selectedOrder.statusHistory}
              onClose={() => setSelectedOrder(null)}
            />
          )}
          <section className="card">
            <h2>My Order History</h2>
            {ordersLoading ? (
              <p className="muted">Loading orders...</p>
            ) : orders.length === 0 ? (
              <p className="muted">You have not placed any orders yet.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Order ID</th>
                      <th>Wholesaler</th>
                      <th>Status</th>
                      <th>Total</th>
                      <th>Placed</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={o.id}>
                        <td>#{o.id}</td>
                        <td>#{o.wholesalerId}</td>
                        <td>
                          <span className="badge">{o.status}</span>
                        </td>
                        <td>${o.totalAmount}</td>
                        <td>{new Date(o.createdAt).toLocaleString()}</td>
                        <td>
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => void handleViewOrder(o.id)}
                            >
                              Track
                            </button>
                            {(o.status === 'PENDING' || o.status === 'CONFIRMED') && (
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                onClick={() => void handleCancelOrder(o.id)}
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
