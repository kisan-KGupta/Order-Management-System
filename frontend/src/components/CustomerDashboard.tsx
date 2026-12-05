import { OrderFilters, type OrderQuery } from './OrderFilters.tsx';
import { usePage } from './ui/usePage.ts';
import { AccountPage } from './AccountPage.tsx';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ProductImage } from './ui/ProductImage.tsx';
import { Modal } from './ui/Modal.tsx';
import { ApiError, formatApiError, ordersApi, productsApi } from '../api/client.ts';
import type { Order, OrderStatusHistoryEntry, Product, User } from '../types/api.ts';
import { formatCents, formatCurrency, toCents } from '../utils/currency.ts';
import { ProductShelfCard } from './catalogue/ProductShelfCard.tsx';
import { DepotOrderButton } from './ui/DepotOrderButton.tsx';
import { OrderDetailPanel } from './OrderDetailPanel.tsx';
import { AlertBanner } from './ui/AlertBanner.tsx';
import { AppShell, type NavItem } from './ui/AppShell.tsx';
import { ConfirmDialog } from './ui/ConfirmDialog.tsx';
import { DataTable, type TableColumn } from './ui/DataTable.tsx';
import { Pagination } from './ui/Pagination.tsx';
import { getOrderStatusVariant } from '../utils/orderStatus.ts';
import { StatusBadge } from './ui/StatusBadge.tsx';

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
  browse: 'Catalogue',
  cart: 'Shopping cart',
  orders: 'My orders',
  account: 'Account settings',
};

function getStockBadge(qty: number) {
  if (qty <= 0) return <StatusBadge label="Out of stock" variant="danger" />;
  if (qty <= 10) return <StatusBadge label={`Low (${qty} left)`} variant="warning" />;
  return <StatusBadge label="In stock" variant="success" />;
}

const PAGES = Object.keys(PAGE_TITLES) as CustomerNav[];

export function CustomerDashboard({ currentUser, onLogout }: CustomerDashboardProps) {
  const [activeNav, setActiveNav] = usePage(PAGES, 'browse');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Catalogue
  const [products, setProducts] = useState<Product[]>([]);
  const [wholesalerOptions, setWholesalerOptions] = useState<Record<string, string>>({});
  const [categories, setCategories] = useState<string[]>([]);
  const request = useRef(0);
  useEffect(() => {
    let live = true;
    productsApi
      .filters()
      .then((result) => {
        if (live) {
          setWholesalerOptions(result.suppliers);
          setCategories(result.categories);
        }
      })
      .catch((err) => {
        if (live) setError(formatApiError(err));
      });
    return () => {
      live = false;
    };
  }, []);
  const [productsLoading, setProductsLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [wholesalerFilter, setWholesalerFilter] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [page, setPage] = useState(1);
  const [totalProducts, setTotalProducts] = useState(0);
  const [detail, setDetail] = useState<Product | null>(null);
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('listed');
  const [appliedSearch, setAppliedSearch] = useState('');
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
  const [orderQuery, setOrderQuery] = useState<OrderQuery>({});
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<{
    order: Order;
    statusHistory: OrderStatusHistoryEntry[];
  } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const ordersSeq = useRef(0);

  const loadProducts = useCallback(async () => {
    const sequence = ++request.current;
    setProductsLoading(true);
    try {
      const res = await productsApi.list({
        search: appliedSearch || undefined,
        category: category || undefined,
        sort,
        ...(wholesalerFilter ? { wholesalerId: wholesalerFilter } : {}),
        ...(stockFilter === 'in_stock'
          ? { inStock: true }
          : stockFilter === 'out_of_stock'
            ? { inStock: false }
            : {}),
        page,
        limit,
      });
      if (sequence !== request.current) return;
      setProducts(res.items);
      setTotalProducts(res.total);
    } catch (err) {
      if (sequence === request.current) setError(formatApiError(err));
    } finally {
      if (sequence === request.current) setProductsLoading(false);
    }
  }, [appliedSearch, category, sort, wholesalerFilter, stockFilter, page]);

  const loadOrders = useCallback(
    async (targetPage = ordersPage) => {
      const seq = ++ordersSeq.current;
      setOrdersLoading(true);
      try {
        const res = await ordersApi.list({ ...orderQuery, page: targetPage, limit: 15 });
        if (seq !== ordersSeq.current) return;
        setOrders(res.items);
        setOrdersTotal(res.total);
      } catch (err) {
        if (seq === ordersSeq.current) setError(formatApiError(err));
      } finally {
        if (seq === ordersSeq.current) setOrdersLoading(false);
      }
    },
    [ordersPage, orderQuery],
  );

  useEffect(() => {
    setError(null);
    if (activeNav === 'browse') {
      void loadProducts();
    } else if (activeNav === 'orders') {
      void loadOrders(ordersPage);
    }
  }, [activeNav, ordersPage, loadProducts, loadOrders]);

  function addToCart(product: Product, quantity = 1) {
    setError(null);
    setNotice(null);

    if (product.stockQuantity <= 0) {
      setError(`${product.name} is currently out of stock.`);
      return;
    }

    const desiredQty = Math.max(1, Math.floor(quantity));
    const cappedQty = Math.min(desiredQty, product.stockQuantity);

    if (cart.length > 0 && cart[0]!.product.wholesalerId !== product.wholesalerId) {
      setSwitchCartItem({ product, quantity: cappedQty });
      return;
    }

    const already = cart.find((item) => item.product.id === product.id)?.quantity ?? 0;
    const added = Math.min(cappedQty, product.stockQuantity - already);
    if (added <= 0) {
      setError('All available units are already in your cart');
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
    setNotice(`Added ${added} × ${product.name} to cart.`);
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
    if (!Number.isInteger(quantity) || quantity < 1) return;
    quantity = Math.min(
      quantity,
      cart.find((item) => item.product.id === productId)?.product.stockQuantity ?? 1,
    );
    setCart((prev) =>
      prev.map((item) => (item.product.id === productId ? { ...item, quantity } : item)),
    );
    setIdempotencyKey(crypto.randomUUID());
  }

  function removeFromCart(productId: string) {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
    setIdempotencyKey(crypto.randomUUID());
  }

  const placedOrderRef = useRef<Order | null>(null);

  async function confirmPlaceOrder(): Promise<boolean> {
    if (cart.length === 0 || placingOrder) return false;
    setError(null);
    setNotice(null);
    setPlacingOrder(true);
    placedOrderRef.current = null;

    try {
      const order = await ordersApi.placeOrder(
        cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
        idempotencyKey,
      );
      placedOrderRef.current = order;
      return true;
    } catch (err) {
      setError(formatApiError(err));
      if (err instanceof ApiError && err.status === 409) {
        await loadProducts();
      }
      setPlacingOrder(false);
      return false;
    }
  }

  function handleOrderAnimationComplete() {
    const order = placedOrderRef.current;
    placedOrderRef.current = null;
    setPlacingOrder(false);
    if (!order) return;
    setCart([]);
    setIdempotencyKey(crypto.randomUUID());
    setConfirmOrderOpen(false);
    setNotice(
      `Order #${order.id} placed successfully (Total: ${formatCurrency(order.totalAmount)}).`,
    );
    setActiveNav('orders');
    void loadProducts();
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
    setAppliedSearch(search.trim());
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
    { id: 'browse', label: 'Catalogue' },
    { id: 'cart', label: 'Shopping cart', badge: cartItemCount > 0 ? cartItemCount : undefined },
    { id: 'orders', label: 'My orders' },
    { id: 'account', label: 'Account settings' },
  ];

  const orderColumns: TableColumn<Order>[] = [
    { key: 'id', header: 'Order', render: (o) => `#${o.id}` },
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
            Track order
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
      onLogout={onLogout}
    >
      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {notice && <AlertBanner type="success" message={notice} onDismiss={() => setNotice(null)} />}

      {activeNav === 'browse' && (
        <section className="surface">
          <div className="surface-header">
            <span className="catalogue-count">
              {totalProducts} {totalProducts === 1 ? 'product' : 'products'}
            </span>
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
                <option value="">All suppliers</option>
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
                <option value="all">All availability</option>
                <option value="in_stock">In stock</option>
                <option value="out_of_stock">Out of stock</option>
              </select>
              <select
                aria-label="Sort catalogue"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(1);
                }}
              >
                <option value="listed">Listing order</option>
                <option value="price-low">Lowest price</option>
                <option value="price-high">Highest price</option>
                <option value="name">Name A–Z</option>
              </select>
              <button type="submit" className="btn btn-sm">
                Search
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

          <nav className="category-nav" aria-label="Product categories">
            {['', ...categories].map((cat) => (
              <button
                key={cat}
                aria-pressed={cat === category}
                onClick={() => {
                  setCategory(cat);
                  setPage(1);
                }}
              >
                {cat || 'All products'}
              </button>
            ))}
          </nav>
          {productsLoading ? (
            <div className="state-box" role="status">
              Loading products…
            </div>
          ) : !products.length ? (
            <p className="state-box">No products match these filters</p>
          ) : (
            <div className="catalogue">
              {products.map((p) => (
                <ProductShelfCard
                  key={p.id}
                  product={p}
                  stockBadge={getStockBadge(p.stockQuantity)}
                  onViewDetails={setDetail}
                  onAddToCart={(item) => addToCart(item)}
                />
              ))}
            </div>
          )}
          <Modal
            open={!!detail}
            title={detail?.name ?? 'Product details'}
            onClose={() => setDetail(null)}
            maxWidth={740}
          >
            {detail && (
              <div className="product-detail">
                <ProductImage product={detail} />
                <div>
                  <code>{detail.sku}</code>
                  <h3>{detail.category}</h3>
                  <p>{detail.description}</p>
                  <p>{detail.wholesalerName}</p>
                  <strong>{formatCurrency(detail.price)}</strong>
                  <p>{detail.stockQuantity} units available</p>
                  <label className="field">
                    Quantity
                    <input
                      type="number"
                      min={1}
                      max={detail.stockQuantity}
                      value={qtySelections[detail.id] ?? 1}
                      onChange={(e) =>
                        setQtySelections({
                          ...qtySelections,
                          [detail.id]: Math.min(
                            detail.stockQuantity,
                            Math.max(1, Math.floor(Number(e.target.value))),
                          ),
                        })
                      }
                    />
                  </label>
                  <p>
                    Subtotal{' '}
                    <strong>
                      {formatCents(toCents(detail.price) * (qtySelections[detail.id] ?? 1))}
                    </strong>
                  </p>
                  <button
                    className="btn btn-primary"
                    disabled={!detail.stockQuantity}
                    onClick={() => {
                      addToCart(detail, qtySelections[detail.id] ?? 1);
                      setDetail(null);
                    }}
                  >
                    Add to cart
                  </button>
                </div>
              </div>
            )}
          </Modal>

          <Pagination page={page} limit={limit} total={totalProducts} onPageChange={setPage} />
        </section>
      )}

      {activeNav === 'cart' && (
        <section className="surface">
          <div className="surface-header">
            <span className="muted">
              {cartItemCount} {cartItemCount === 1 ? 'item' : 'items'}
            </span>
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
                Catalogue
              </button>
            </div>
          ) : (
            <>
              <div className="table-wrap">
                <table className="cart-table">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Product</th>
                      <th>Unit price (NPR)</th>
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
                          <div className="item-name">
                            <ProductImage product={item.product} />
                            <strong>{item.product.name}</strong>
                          </div>
                        </td>
                        <td data-label="Unit price">{formatCurrency(item.product.price)}</td>
                        <td data-label="Quantity">
                          <input
                            type="number"
                            aria-label={`Cart quantity for ${item.product.name}`}
                            min={1}
                            max={Math.max(1, item.product.stockQuantity)}
                            value={item.quantity}
                            onChange={(e) => updateCartQty(item.product.id, Number(e.target.value))}
                            style={{ width: 76 }}
                          />
                        </td>
                        <td data-label="Available">{item.product.stockQuantity}</td>
                        <td data-label="Line total">
                          {formatCents(toCents(item.product.price) * item.quantity)}
                        </td>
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

              <div className="checkout-summary">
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
                      Price and availability are checked at checkout.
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
            <span className="muted">
              {ordersTotal} {ordersTotal === 1 ? 'order' : 'orders'}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void loadOrders(ordersPage)}
            >
              Refresh
            </button>
          </div>

          <OrderFilters
            value={orderQuery}
            onChange={(next) => {
              setOrderQuery(next);
              setOrdersPage(1);
            }}
          />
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

      {activeNav === 'account' && <AccountPage user={currentUser} onLogout={onLogout} />}

      <ConfirmDialog
        open={switchCartItem !== null}
        title="Replace Shopping cart?"
        message={`Your cart currently contains items from ${cartWholesalerLabel}. Orders must contain products from a single wholesaler. Replace your cart with ${switchCartItem?.product.name ?? ''} from ${switchCartItem?.product.wholesalerName ?? `Wholesaler #${switchCartItem?.product.wholesalerId ?? ''}`}?`}
        confirmLabel="Replace Cart"
        onConfirm={confirmSwitchWholesalerCart}
        onCancel={() => setSwitchCartItem(null)}
      />

      <Modal
        open={confirmOrderOpen}
        title="Confirm Order Placement"
        onClose={() => {
          if (!placingOrder) setConfirmOrderOpen(false);
        }}
        maxWidth={460}
      >
        <p style={{ marginTop: 0 }}>
          Place order with <strong>{cartWholesalerLabel}</strong> for{' '}
          <strong>{cartItemCount}</strong> item{cartItemCount === 1 ? '' : 's'} totaling{' '}
          <strong>{formatCents(cartTotalCents)}</strong>?
        </p>
        {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
        <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: '1rem' }}>
          <button
            type="button"
            className="btn"
            disabled={placingOrder}
            onClick={() => setConfirmOrderOpen(false)}
          >
            Cancel
          </button>
          <DepotOrderButton
            label="Confirm & Place Order"
            disabled={cart.length === 0}
            onOrder={confirmPlaceOrder}
            onSuccessComplete={handleOrderAnimationComplete}
          />
        </div>
      </Modal>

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
