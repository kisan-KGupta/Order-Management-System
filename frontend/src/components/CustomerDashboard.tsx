import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError, formatApiError, ordersApi, productsApi } from '../api/client.ts';
import type { Order, OrderStatusHistoryEntry, Product, User } from '../types/api.ts';
import { formatCents, formatCurrency, toCents } from '../utils/currency.ts';
import { OrderDetailPanel } from './OrderDetailPanel.tsx';
import { AlertBanner } from './ui/AlertBanner.tsx';
import { AppShell, type NavItem } from './ui/AppShell.tsx';
import { ConfirmDialog } from './ui/ConfirmDialog.tsx';
import { DataTable, type TableColumn } from './ui/DataTable.tsx';
import { Pagination } from './ui/Pagination.tsx';
import { getOrderStatusVariant, StatusBadge } from './ui/StatusBadge.tsx';

type CustomerNav = 'browse' | 'cart' | 'orders' | 'account';
type StockFilter = 'all' | 'in_stock' | 'out_of_stock';

interface CartEntry {
  product: Product;
  quantity: number;
}

interface PendingSwitchItem {
  product: Product;
  quantity: number;
}

interface CustomerDashboardProps {
  currentUser: User;
  onLogout: () => void;
}

const PAGE_TITLES: Record<CustomerNav, string> = {
  browse: 'Browse Products',
  cart: 'Shopping Cart',
  orders: 'My Orders',
  account: 'My Account',
};

function getStockBadge(qty: number) {
  if (qty <= 0) return <StatusBadge label="Out of Stock" variant="danger" />;
  if (qty <= 10) return <StatusBadge label={`Low (${qty} left)`} variant="warning" />;
  return <StatusBadge label="In Stock" variant="success" />;
}

export function CustomerDashboard({ currentUser, onLogout }: CustomerDashboardProps) {
  const [activeNav, setActiveNav] = useState<CustomerNav>('browse');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Catalogue
  const [products, setProducts] = useState<Product[]>([]);
  const [wholesalerOptions, setWholesalerOptions] = useState<Record<string, string>>({});
  const [productsLoading, setProductsLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [wholesalerFilter, setWholesalerFilter] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [page, setPage] = useState(1);
  const [totalProducts, setTotalProducts] = useState(0);
  const [qtySelections, setQtySelections] = useState<Record<string, number>>({});
  const limit = 12;

  // Cart & Idempotency (idempotencyKey stays internal; never displayed in customer UI)
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());
  const [switchCartItem, setSwitchCartItem] = useState<PendingSwitchItem | null>(null);
  const [confirmOrderOpen, setConfirmOrderOpen] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);

  // Orders
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<{
    order: Order;
    statusHistory: OrderStatusHistoryEntry[];
  } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadProducts = useCallback(async () => {
    setProductsLoading(true);
    try {
      const res = await productsApi.list({
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(wholesalerFilter ? { wholesalerId: wholesalerFilter } : {}),
        ...(stockFilter === 'in_stock'
          ? { inStock: true }
          : stockFilter === 'out_of_stock'
            ? { inStock: false }
            : {}),
        page,
        limit,
      });
      setProducts(res.items);
      setTotalProducts(res.total);
      setWholesalerOptions((prev) => {
        const next = { ...prev };
        for (const p of res.items) {
          next[p.wholesalerId] = p.wholesalerName ?? `Wholesaler #${p.wholesalerId}`;
        }
        return next;
      });
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setProductsLoading(false);
    }
  }, [search, wholesalerFilter, stockFilter, page]);

  const loadOrders = useCallback(async (targetPage = ordersPage) => {
    setOrdersLoading(true);
    try {
      const res = await ordersApi.list({ page: targetPage, limit: 15 });
      setOrders(res.items);
      setOrdersTotal(res.total);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setOrdersLoading(false);
    }
  }, [ordersPage]);

  useEffect(() => {
    setError(null);
    if (activeNav === 'browse') {
      void loadProducts();
    } else if (activeNav === 'orders') {
      void loadOrders(ordersPage);
    }
  }, [activeNav, ordersPage, loadProducts, loadOrders]);

  function addToCart(product: Product) {
    setError(null);
    setNotice(null);

    if (product.stockQuantity <= 0) {
      setError(`${product.name} is currently out of stock.`);
      return;
    }

    const desiredQty = Math.max(1, qtySelections[product.id] ?? 1);
    const cappedQty = Math.min(desiredQty, product.stockQuantity);

    if (cart.length > 0 && cart[0]!.product.wholesalerId !== product.wholesalerId) {
      setSwitchCartItem({ product, quantity: cappedQty });
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id
            ? {
                ...item,
                product,
                quantity: Math.min(item.quantity + cappedQty, product.stockQuantity),
              }
            : item,
        );
      }
      return [...prev, { product, quantity: cappedQty }];
    });
    setIdempotencyKey(crypto.randomUUID());
    setNotice(`Added ${cappedQty} × ${product.name} to cart.`);
  }

  function confirmSwitchWholesalerCart() {
    if (!switchCartItem) return;
    setCart([{ product: switchCartItem.product, quantity: switchCartItem.quantity }]);
    setIdempotencyKey(crypto.randomUUID());
    setNotice(
      `Cart replaced with ${switchCartItem.quantity} × ${switchCartItem.product.name} from ${switchCartItem.product.wholesalerName ?? `Wholesaler #${switchCartItem.product.wholesalerId}`}.`,
    );
    setSwitchCartItem(null);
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

  async function confirmPlaceOrder() {
    if (cart.length === 0) return;
    setError(null);
    setNotice(null);
    setPlacingOrder(true);

    try {
      const order = await ordersApi.placeOrder(
        cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
        idempotencyKey,
      );
      setCart([]);
      setIdempotencyKey(crypto.randomUUID());
      setConfirmOrderOpen(false);
      setNotice(`Order #${order.id} placed successfully (Total: ${formatCurrency(order.totalAmount)}).`);
      setActiveNav('orders');
      await loadProducts();
    } catch (err) {
      setConfirmOrderOpen(false);
      setError(formatApiError(err));
      if (err instanceof ApiError && err.status === 409) {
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

  async function confirmCancelOrder() {
    if (!cancelTarget) return;
    setCancelling(true);
    setError(null);
    setNotice(null);
    try {
      await ordersApi.cancel(cancelTarget.id, 'Cancelled by customer');
      setNotice(`Order #${cancelTarget.id} cancelled.`);
      setCancelTarget(null);
      await loadOrders(ordersPage);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setCancelling(false);
    }
  }

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    setPage(1);
    void loadProducts();
  }

  const cartItemCount = cart.reduce((sum, i) => sum + i.quantity, 0);
  const cartTotalCents = cart.reduce(
    (sum, item) => sum + toCents(item.product.price) * item.quantity,
    0,
  );
  const cartWholesalerLabel =
    cart.length > 0
      ? (cart[0]!.product.wholesalerName ?? `Wholesaler #${cart[0]!.product.wholesalerId}`)
      : '';

  const navItems: NavItem[] = [
    { id: 'browse', label: 'Browse Products' },
    { id: 'cart', label: 'Shopping Cart', badge: cartItemCount > 0 ? cartItemCount : undefined },
    { id: 'orders', label: 'My Orders' },
    { id: 'account', label: 'My Account' },
  ];

  const catalogueColumns: TableColumn<Product>[] = [
    { key: 'sku', header: 'SKU', render: (p) => <code>{p.sku}</code> },
    {
      key: 'name',
      header: 'Product',
      render: (p) => (
        <>
          <strong>{p.name}</strong>
          {p.description ? <div className="muted">{p.description}</div> : null}
        </>
      ),
    },
    {
      key: 'wholesaler',
      header: 'Wholesaler',
      render: (p) => p.wholesalerName ?? `Wholesaler #${p.wholesalerId}`,
    },
    { key: 'price', header: 'Price (NPR)', render: (p) => formatCurrency(p.price) },
    { key: 'stockQty', header: 'Available', render: (p) => p.stockQuantity },
    { key: 'stockStatus', header: 'Status', render: (p) => getStockBadge(p.stockQuantity) },
    {
      key: 'action',
      header: 'Order',
      render: (p) => (
        <div className="btn-row">
          <input
            type="number"
            aria-label={`Quantity for ${p.name}`}
            min={1}
            max={Math.max(1, p.stockQuantity)}
            disabled={p.stockQuantity <= 0}
            value={qtySelections[p.id] ?? 1}
            onChange={(e) =>
              setQtySelections((prev) => ({
                ...prev,
                [p.id]: Math.max(1, Number(e.target.value)),
              }))
            }
            style={{ width: 64 }}
          />
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={p.stockQuantity <= 0}
            onClick={() => addToCart(p)}
          >
            Add to Cart
          </button>
        </div>
      ),
    },
  ];

  const orderColumns: TableColumn<Order>[] = [
    { key: 'id', header: 'Order ID', render: (o) => `#${o.id}` },
    {
      key: 'wholesaler',
      header: 'Wholesaler',
      render: (o) => o.wholesalerName ?? `Wholesaler #${o.wholesalerId}`,
    },
    {
      key: 'status',
      header: 'Status',
      render: (o) => <StatusBadge label={o.status} variant={getOrderStatusVariant(o.status)} />,
    },
    { key: 'total', header: 'Total (NPR)', render: (o) => formatCurrency(o.totalAmount) },
    { key: 'created', header: 'Placed', render: (o) => new Date(o.createdAt).toLocaleString() },
    {
      key: 'actions',
      header: 'Actions',
      render: (o) => (
        <div className="btn-row">
          <button type="button" className="btn btn-sm" onClick={() => void handleViewOrder(o.id)}>
            Track Order
          </button>
          {(o.status === 'PENDING' || o.status === 'CONFIRMED') && (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => setCancelTarget(o)}
            >
              Cancel
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <AppShell
      user={currentUser}
      navItems={navItems}
      activeNav={activeNav}
      onNavChange={(id) => setActiveNav(id as CustomerNav)}
      pageTitle={PAGE_TITLES[activeNav]}
      breadcrumb={`Customer / ${PAGE_TITLES[activeNav]}`}
      onLogout={onLogout}
    >
      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {notice && <AlertBanner type="success" message={notice} onDismiss={() => setNotice(null)} />}

      {activeNav === 'browse' && (
        <section className="surface">
          <div className="surface-header">
            <h2>Active Product Catalogue</h2>
            <form onSubmit={handleSearchSubmit} className="btn-row">
              <input
                type="search"
                aria-label="Search products by name or SKU"
                placeholder="Search name or SKU..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
              <select
                aria-label="Filter by wholesaler"
                value={wholesalerFilter}
                onChange={(e) => {
                  setWholesalerFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Wholesalers</option>
                {Object.entries(wholesalerOptions).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by stock availability"
                value={stockFilter}
                onChange={(e) => {
                  setStockFilter(e.target.value as StockFilter);
                  setPage(1);
                }}
              >
                <option value="all">All Availability</option>
                <option value="in_stock">In Stock Only</option>
                <option value="out_of_stock">Out of Stock</option>
              </select>
              <button type="submit" className="btn btn-sm">
                Apply
              </button>
              {cartItemCount > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setActiveNav('cart')}
                >
                  View Cart ({cartItemCount})
                </button>
              )}
            </form>
          </div>

          <DataTable
            columns={catalogueColumns}
            rows={products}
            rowKey={(p) => p.id}
            loading={productsLoading}
            emptyMessage="No active products match your filters."
          />

          <Pagination
            page={page}
            limit={limit}
            total={totalProducts}
            onPageChange={setPage}
          />
        </section>
      )}

      {activeNav === 'cart' && (
        <section className="surface">
          <div className="surface-header">
            <h2>Shopping Cart</h2>
            {cart.length > 0 && (
              <span className="muted">
                Supplier: <strong>{cartWholesalerLabel}</strong>
              </span>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="state-box muted">
              Your cart is empty.{' '}
              <button
                type="button"
                className="btn btn-sm btn-primary"
                style={{ marginLeft: '0.5rem' }}
                onClick={() => setActiveNav('browse')}
              >
                Browse Products
              </button>
            </div>
          ) : (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Product</th>
                      <th>Unit Price (NPR)</th>
                      <th>Quantity</th>
                      <th>Available</th>
                      <th>Line Total</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cart.map((item) => (
                      <tr key={item.product.id}>
                        <td>
                          <code>{item.product.sku}</code>
                        </td>
                        <td>
                          <strong>{item.product.name}</strong>
                        </td>
                        <td>{formatCurrency(item.product.price)}</td>
                        <td>
                          <input
                            type="number"
                            aria-label={`Cart quantity for ${item.product.name}`}
                            min={1}
                            max={Math.max(1, item.product.stockQuantity)}
                            value={item.quantity}
                            onChange={(e) =>
                              updateCartQty(item.product.id, Number(e.target.value))
                            }
                            style={{ width: 76 }}
                          />
                        </td>
                        <td>{item.product.stockQuantity}</td>
                        <td>{formatCents(toCents(item.product.price) * item.quantity)}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => removeFromCart(item.product.id)}
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div
                className="surface"
                style={{ marginTop: '1.25rem', marginBottom: 0, background: '#f8fafc' }}
              >
                <div className="btn-row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <div>
                      <strong>Order Summary</strong> — {cartWholesalerLabel} ({cartItemCount} item
                      {cartItemCount === 1 ? '' : 's'})
                    </div>
                    <div style={{ fontSize: '1.1rem', marginTop: '0.25rem' }}>
                      Estimated Total: <strong>{formatCents(cartTotalCents)}</strong>
                    </div>
                    <div className="muted" style={{ fontSize: '0.78rem', marginTop: '0.2rem' }}>
                      Final unit prices, totals, and stock availability are verified by the server.
                    </div>
                  </div>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn"
                      disabled={placingOrder}
                      onClick={() => {
                        setCart([]);
                        setIdempotencyKey(crypto.randomUUID());
                      }}
                    >
                      Clear Cart
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={placingOrder}
                      onClick={() => setConfirmOrderOpen(true)}
                    >
                      {placingOrder ? 'Placing Order...' : 'Place Order'}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {activeNav === 'orders' && (
        <section className="surface">
          <div className="surface-header">
            <h2>My Order History</h2>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void loadOrders(ordersPage)}
            >
              Refresh
            </button>
          </div>

          <DataTable
            columns={orderColumns}
            rows={orders}
            rowKey={(o) => o.id}
            loading={ordersLoading}
            emptyMessage="You have not placed any orders yet."
          />

          <Pagination
            page={ordersPage}
            limit={15}
            total={ordersTotal}
            onPageChange={setOrdersPage}
          />
        </section>
      )}

      {activeNav === 'account' && (
        <section className="surface">
          <h2>My Account</h2>
          <p className="muted">Authenticated profile information from your active session.</p>
          <div className="table-wrap">
            <table>
              <tbody>
                <tr>
                  <th>User ID</th>
                  <td>#{currentUser.id}</td>
                </tr>
                <tr>
                  <th>Full Name</th>
                  <td>{currentUser.fullName}</td>
                </tr>
                <tr>
                  <th>Email</th>
                  <td>{currentUser.email}</td>
                </tr>
                <tr>
                  <th>Role</th>
                  <td>
                    <StatusBadge label={currentUser.role} variant="info" />
                  </td>
                </tr>
                <tr>
                  <th>Account Status</th>
                  <td>
                    <StatusBadge
                      label={currentUser.isActive ? 'Active' : 'Disabled'}
                      variant={currentUser.isActive ? 'success' : 'danger'}
                    />
                  </td>
                </tr>
                {currentUser.createdAt && (
                  <tr>
                    <th>Member Since</th>
                    <td>{new Date(currentUser.createdAt).toLocaleString()}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <ConfirmDialog
        open={switchCartItem !== null}
        title="Replace Shopping Cart?"
        message={`Your cart currently contains items from ${cartWholesalerLabel}. Orders must contain products from a single wholesaler. Replace your cart with ${switchCartItem?.product.name ?? ''} from ${switchCartItem?.product.wholesalerName ?? `Wholesaler #${switchCartItem?.product.wholesalerId ?? ''}`}?`}
        confirmLabel="Replace Cart"
        onConfirm={confirmSwitchWholesalerCart}
        onCancel={() => setSwitchCartItem(null)}
      />

      <ConfirmDialog
        open={confirmOrderOpen}
        title="Confirm Order Placement"
        message={`Place order with ${cartWholesalerLabel} for ${cartItemCount} item(s) totaling ${formatCents(cartTotalCents)}?`}
        confirmLabel="Confirm & Place Order"
        busy={placingOrder}
        onConfirm={() => void confirmPlaceOrder()}
        onCancel={() => setConfirmOrderOpen(false)}
      />

      <ConfirmDialog
        open={cancelTarget !== null}
        title="Cancel Order"
        message={`Cancel Order #${cancelTarget?.id ?? ''}? Reserved stock will be restored.`}
        confirmLabel="Cancel Order"
        confirmVariant="danger"
        busy={cancelling}
        onConfirm={() => void confirmCancelOrder()}
        onCancel={() => setCancelTarget(null)}
      />

      {selectedOrder && (
        <OrderDetailPanel
          order={selectedOrder.order}
          statusHistory={selectedOrder.statusHistory}
          onClose={() => setSelectedOrder(null)}
        />
      )}
    </AppShell>
  );
}
