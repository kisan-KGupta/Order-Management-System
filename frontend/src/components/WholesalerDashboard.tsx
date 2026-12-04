import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatApiError, ordersApi, productsApi, wholesalerApi } from '../api/client.ts';
import { formatCurrency } from '../utils/currency.ts';
import type {
  CustomerSummary,
  Order,
  OrderStatusHistoryEntry,
  Product,
  StockMovement,
  User,
} from '../types/api.ts';
import { OrderDetailPanel } from './OrderDetailPanel.tsx';
import { AlertBanner } from './ui/AlertBanner.tsx';
import { AppShell, type NavItem } from './ui/AppShell.tsx';
import { ConfirmDialog } from './ui/ConfirmDialog.tsx';
import { DataTable, type TableColumn } from './ui/DataTable.tsx';
import { Modal } from './ui/Modal.tsx';
import { Pagination } from './ui/Pagination.tsx';
import { getOrderStatusVariant, StatusBadge } from './ui/StatusBadge.tsx';

type WholesalerNav = 'overview' | 'products' | 'inventory' | 'orders' | 'customers' | 'movements';

const LOW_STOCK_THRESHOLD = 10;

interface WholesalerDashboardProps {
  currentUser: User;
  onLogout: () => void;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'products', label: 'Products' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'orders', label: 'Orders' },
  { id: 'customers', label: 'Customers' },
  { id: 'movements', label: 'Stock Movements' },
];

const PAGE_TITLES: Record<WholesalerNav, string> = {
  overview: 'Wholesaler Overview',
  products: 'Product Management',
  inventory: 'Inventory & Stock Adjustments',
  orders: 'Incoming Orders',
  customers: 'Associated Customers',
  movements: 'Stock Movement History',
};

function getStockBadge(qty: number) {
  if (qty <= 0) return <StatusBadge label="Out of Stock (0)" variant="danger" />;
  if (qty <= LOW_STOCK_THRESHOLD) return <StatusBadge label={`Low (${qty})`} variant="warning" />;
  return <StatusBadge label={`In Stock (${qty})`} variant="success" />;
}

export function WholesalerDashboard({ currentUser, onLogout }: WholesalerDashboardProps) {
  const [activeNav, setActiveNav] = useState<WholesalerNav>('overview');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Products
  const [products, setProducts] = useState<Product[]>([]);
  const [productsTotal, setProductsTotal] = useState(0);
  const [productsLoading, setProductsLoading] = useState(false);

  // Create product modal
  const [createOpen, setCreateOpen] = useState(false);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [initialStock, setInitialStock] = useState('0');
  const [creatingProduct, setCreatingProduct] = useState(false);

  // Edit product modal
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Deactivate confirm
  const [deactivateTarget, setDeactivateTarget] = useState<Product | null>(null);
  const [deactivating, setDeactivating] = useState(false);

  // Stock adjustment modal
  const [stockTarget, setStockTarget] = useState<Product | null>(null);
  const [quantityDelta, setQuantityDelta] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  // Stock movements
  const [selectedMovementProductId, setSelectedMovementProductId] = useState<string>('');
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [movementsTotal, setMovementsTotal] = useState(0);
  const [movementsPage, setMovementsPage] = useState(1);
  const [movementsLoading, setMovementsLoading] = useState(false);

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

  // Customers
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [customersLoading, setCustomersLoading] = useState(false);

  const loadProducts = useCallback(async () => {
    setProductsLoading(true);
    try {
      const res = await productsApi.list({
        wholesalerId: currentUser.id,
        page: 1,
        limit: 100,
      });
      setProducts(res.items);
      setProductsTotal(res.total);
      if (res.items.length > 0 && !selectedMovementProductId) {
        setSelectedMovementProductId(res.items[0]!.id);
      }
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setProductsLoading(false);
    }
  }, [currentUser.id, selectedMovementProductId]);

  const loadOrders = useCallback(async (page = ordersPage) => {
    setOrdersLoading(true);
    try {
      const res = await ordersApi.list({ page, limit: 15 });
      setOrders(res.items);
      setOrdersTotal(res.total);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setOrdersLoading(false);
    }
  }, [ordersPage]);

  const loadCustomers = useCallback(async () => {
    setCustomersLoading(true);
    try {
      const data = await wholesalerApi.listCustomers();
      setCustomers(data);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setCustomersLoading(false);
    }
  }, []);

  const loadMovements = useCallback(async (productId: string, page = movementsPage) => {
    if (!productId) return;
    setMovementsLoading(true);
    try {
      const res = await productsApi.listStockMovements(productId, page, 20);
      setMovements(res.items);
      setMovementsTotal(res.total);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setMovementsLoading(false);
    }
  }, [movementsPage]);

  useEffect(() => {
    setError(null);
    if (activeNav === 'overview') {
      void loadProducts();
      void loadOrders(1);
      void loadCustomers();
    } else if (activeNav === 'products' || activeNav === 'inventory') {
      void loadProducts();
    } else if (activeNav === 'orders') {
      void loadOrders(ordersPage);
    } else if (activeNav === 'customers') {
      void loadCustomers();
    } else if (activeNav === 'movements') {
      void loadProducts();
      if (selectedMovementProductId) {
        void loadMovements(selectedMovementProductId, movementsPage);
      }
    }
  }, [
    activeNav,
    ordersPage,
    movementsPage,
    selectedMovementProductId,
    loadProducts,
    loadOrders,
    loadCustomers,
    loadMovements,
  ]);

  async function handleCreateProduct(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setCreatingProduct(true);
    try {
      const created = await productsApi.create({
        sku: sku.trim(),
        name: name.trim(),
        description: description.trim(),
        price: price.trim(),
        initialStock: Number(initialStock),
      });
      setSku('');
      setName('');
      setDescription('');
      setPrice('');
      setInitialStock('0');
      setCreateOpen(false);
      setNotice(`Created product ${created.sku} (${created.name}).`);
      await loadProducts();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setCreatingProduct(false);
    }
  }

  function openEditModal(p: Product) {
    setEditingProduct(p);
    setEditName(p.name);
    setEditDescription(p.description);
    setEditPrice(p.price);
    setError(null);
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingProduct) return;
    setError(null);
    setNotice(null);
    setSavingEdit(true);
    try {
      const updated = await productsApi.update(editingProduct.id, {
        name: editName.trim(),
        description: editDescription.trim(),
        price: editPrice.trim(),
      });
      setEditingProduct(null);
      setNotice(`Updated product ${updated.sku}.`);
      await loadProducts();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setSavingEdit(false);
    }
  }

  async function confirmDeactivate() {
    if (!deactivateTarget) return;
    setDeactivating(true);
    setError(null);
    setNotice(null);
    try {
      await productsApi.deactivate(deactivateTarget.id);
      setNotice(`Deactivated product ${deactivateTarget.sku}.`);
      setDeactivateTarget(null);
      await loadProducts();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setDeactivating(false);
    }
  }

  async function handleAdjustStock(e: FormEvent) {
    e.preventDefault();
    if (!stockTarget) return;
    setError(null);
    setNotice(null);
    setAdjusting(true);
    try {
      const delta = Number(quantityDelta);
      const res = await productsApi.adjustStock(stockTarget.id, {
        quantityDelta: delta,
        reason: adjustReason.trim(),
      });
      setNotice(
        `Adjusted ${res.product.sku} stock by ${delta > 0 ? `+${delta}` : delta}. New balance: ${res.product.stockQuantity}.`,
      );
      setStockTarget(null);
      setQuantityDelta('');
      setAdjustReason('');
      await loadProducts();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setAdjusting(false);
    }
  }

  async function handleOrderTransition(
    orderId: string,
    nextStatus: 'CONFIRMED' | 'SHIPPED' | 'DELIVERED',
  ) {
    setError(null);
    setNotice(null);
    try {
      await ordersApi.updateStatus(orderId, nextStatus);
      setNotice(`Order #${orderId} updated to ${nextStatus}.`);
      await loadOrders(ordersPage);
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
      await ordersApi.cancel(cancelTarget.id, 'Cancelled by wholesaler');
      setNotice(`Order #${cancelTarget.id} cancelled and stock restored.`);
      setCancelTarget(null);
      await loadOrders(ordersPage);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setCancelling(false);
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

  const lowStockProducts = products.filter((p) => p.stockQuantity <= LOW_STOCK_THRESHOLD);
  const outOfStockCount = products.filter((p) => p.stockQuantity === 0).length;

  const productColumns: TableColumn<Product>[] = [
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
    { key: 'price', header: 'Unit Price (NPR)', render: (p) => formatCurrency(p.price) },
    { key: 'stock', header: 'Stock', render: (p) => getStockBadge(p.stockQuantity) },
    {
      key: 'actions',
      header: 'Actions',
      render: (p) => (
        <div className="btn-row">
          <button type="button" className="btn btn-sm" onClick={() => openEditModal(p)}>
            Edit
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setStockTarget(p)}>
            Adjust Stock
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setSelectedMovementProductId(p.id);
              setMovementsPage(1);
              setActiveNav('movements');
            }}
          >
            History
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => setDeactivateTarget(p)}
          >
            Deactivate
          </button>
        </div>
      ),
    },
  ];

  const inventoryColumns: TableColumn<Product>[] = [
    { key: 'sku', header: 'SKU', render: (p) => <code>{p.sku}</code> },
    { key: 'name', header: 'Product', render: (p) => <strong>{p.name}</strong> },
    { key: 'qty', header: 'Current Stock', render: (p) => p.stockQuantity },
    { key: 'status', header: 'Status', render: (p) => getStockBadge(p.stockQuantity) },
    {
      key: 'actions',
      header: 'Actions',
      render: (p) => (
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => setStockTarget(p)}
        >
          Adjust Stock
        </button>
      ),
    },
  ];

  const orderColumns: TableColumn<Order>[] = [
    { key: 'id', header: 'Order ID', render: (o) => `#${o.id}` },
    {
      key: 'customer',
      header: 'Customer',
      render: (o) =>
        o.customer ? `${o.customer.fullName} (${o.customer.email})` : `#${o.customerId}`,
    },
    { key: 'total', header: 'Total (NPR)', render: (o) => formatCurrency(o.totalAmount) },
    {
      key: 'status',
      header: 'Status',
      render: (o) => <StatusBadge label={o.status} variant={getOrderStatusVariant(o.status)} />,
    },
    { key: 'created', header: 'Created', render: (o) => new Date(o.createdAt).toLocaleString() },
    {
      key: 'actions',
      header: 'Actions',
      render: (o) => (
        <div className="btn-row">
          <button type="button" className="btn btn-sm" onClick={() => void handleViewOrder(o.id)}>
            Details
          </button>
          {o.status === 'PENDING' && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => void handleOrderTransition(o.id, 'CONFIRMED')}
            >
              Confirm
            </button>
          )}
          {o.status === 'CONFIRMED' && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => void handleOrderTransition(o.id, 'SHIPPED')}
            >
              Ship
            </button>
          )}
          {o.status === 'SHIPPED' && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => void handleOrderTransition(o.id, 'DELIVERED')}
            >
              Deliver
            </button>
          )}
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

  const movementColumns: TableColumn<StockMovement>[] = [
    { key: 'date', header: 'Timestamp', render: (m) => new Date(m.createdAt).toLocaleString() },
    {
      key: 'type',
      header: 'Movement Type',
      render: (m) => <StatusBadge label={m.movementType} variant="neutral" />,
    },
    {
      key: 'delta',
      header: 'Delta',
      render: (m) => (m.quantityDelta > 0 ? `+${m.quantityDelta}` : String(m.quantityDelta)),
    },
    { key: 'balance', header: 'Balance After', render: (m) => m.balanceAfter },
    { key: 'reason', header: 'Reason', render: (m) => m.reason },
  ];

  const customerColumns: TableColumn<CustomerSummary>[] = [
    { key: 'id', header: 'Customer ID', render: (c) => `#${c.id}` },
    { key: 'name', header: 'Full Name', render: (c) => <strong>{c.fullName}</strong> },
    { key: 'email', header: 'Email', render: (c) => c.email },
  ];

  return (
    <AppShell
      user={currentUser}
      navItems={NAV_ITEMS}
      activeNav={activeNav}
      onNavChange={(id) => setActiveNav(id as WholesalerNav)}
      pageTitle={PAGE_TITLES[activeNav]}
      breadcrumb={`Wholesaler / ${PAGE_TITLES[activeNav]}`}
      onLogout={onLogout}
    >
      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {notice && <AlertBanner type="success" message={notice} onDismiss={() => setNotice(null)} />}

      {activeNav === 'overview' && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Active Products</div>
              <div className="kpi-value">{productsLoading ? '—' : productsTotal}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Low Stock (&le; {LOW_STOCK_THRESHOLD})</div>
              <div className="kpi-value">{productsLoading ? '—' : lowStockProducts.length}</div>
              <div className="kpi-note">{outOfStockCount} out of stock</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Total Orders</div>
              <div className="kpi-value">{ordersLoading ? '—' : ordersTotal}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Associated Customers</div>
              <div className="kpi-value">{customersLoading ? '—' : customers.length}</div>
            </div>
          </div>

          <section className="surface">
            <div className="surface-header">
              <h2>Low Stock Attention</h2>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setActiveNav('inventory')}
              >
                Manage Inventory
              </button>
            </div>
            <DataTable
              columns={inventoryColumns}
              rows={lowStockProducts}
              rowKey={(p) => p.id}
              loading={productsLoading}
              emptyMessage="All active products are well stocked."
            />
          </section>
        </>
      )}

      {activeNav === 'products' && (
        <section className="surface">
          <div className="surface-header">
            <h2>My Products ({productsTotal})</h2>
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              + Add Product
            </button>
          </div>
          <DataTable
            columns={productColumns}
            rows={products}
            rowKey={(p) => p.id}
            loading={productsLoading}
            emptyMessage="No active products yet. Click '+ Add Product' to create one."
          />
        </section>
      )}

      {activeNav === 'inventory' && (
        <section className="surface">
          <div className="surface-header">
            <h2>Inventory Levels</h2>
            <button type="button" className="btn btn-sm" onClick={() => void loadProducts()}>
              Refresh
            </button>
          </div>
          <DataTable
            columns={inventoryColumns}
            rows={products}
            rowKey={(p) => p.id}
            loading={productsLoading}
            emptyMessage="No active products found."
          />
        </section>
      )}

      {activeNav === 'orders' && (
        <section className="surface">
          <div className="surface-header">
            <h2>Incoming Orders</h2>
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
            emptyMessage="No orders have been placed for your products yet."
          />
          <Pagination
            page={ordersPage}
            limit={15}
            total={ordersTotal}
            onPageChange={setOrdersPage}
          />
        </section>
      )}

      {activeNav === 'customers' && (
        <section className="surface">
          <div className="surface-header">
            <h2>Associated Customers</h2>
            <span className="muted">Customers who have ordered your products</span>
          </div>
          <DataTable
            columns={customerColumns}
            rows={customers}
            rowKey={(c) => c.id}
            loading={customersLoading}
            emptyMessage="No customers have ordered from you yet."
          />
        </section>
      )}

      {activeNav === 'movements' && (
        <section className="surface">
          <div className="surface-header">
            <h2>Stock Movement Ledger</h2>
            <div className="btn-row">
              <label htmlFor="movement-product-select" className="muted">
                Product:
              </label>
              <select
                id="movement-product-select"
                value={selectedMovementProductId}
                onChange={(e) => {
                  setSelectedMovementProductId(e.target.value);
                  setMovementsPage(1);
                }}
              >
                {products.length === 0 ? (
                  <option value="">No active products</option>
                ) : (
                  products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <DataTable
            columns={movementColumns}
            rows={movements}
            rowKey={(m) => m.id}
            loading={movementsLoading}
            emptyMessage="No stock movements recorded for the selected product."
          />
          <Pagination
            page={movementsPage}
            limit={20}
            total={movementsTotal}
            onPageChange={setMovementsPage}
          />
        </section>
      )}

      <Modal open={createOpen} title="Add New Product" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreateProduct} className="form-stack">
          <div className="field">
            <label htmlFor="prod-sku">SKU</label>
            <input
              id="prod-sku"
              type="text"
              required
              value={sku}
              onChange={(e) => setSku(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="prod-name">Product Name</label>
            <input
              id="prod-name"
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="prod-price">Unit Price (NPR)</label>
            <input
              id="prod-price"
              type="text"
              required
              placeholder="1450.00"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="prod-stock">Initial Stock</label>
            <input
              id="prod-stock"
              type="number"
              required
              min={0}
              step={1}
              value={initialStock}
              onChange={(e) => setInitialStock(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="prod-desc">Description</label>
            <textarea
              id="prod-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setCreateOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={creatingProduct}>
              {creatingProduct ? 'Creating...' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={editingProduct !== null}
        title={`Edit Product (${editingProduct?.sku ?? ''})`}
        onClose={() => setEditingProduct(null)}
      >
        <form onSubmit={handleSaveEdit} className="form-stack">
          <div className="field">
            <label htmlFor="edit-name">Product Name</label>
            <input
              id="edit-name"
              type="text"
              required
              minLength={2}
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="edit-price">Unit Price (NPR)</label>
            <input
              id="edit-price"
              type="text"
              required
              value={editPrice}
              onChange={(e) => setEditPrice(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="edit-desc">Description</label>
            <textarea
              id="edit-desc"
              rows={2}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />
          </div>
          <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setEditingProduct(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={savingEdit}>
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={stockTarget !== null}
        title={`Adjust Stock — ${stockTarget?.sku ?? ''}`}
        onClose={() => setStockTarget(null)}
      >
        <p className="muted" style={{ marginTop: 0 }}>
          Current stock: <strong>{stockTarget?.stockQuantity ?? 0}</strong>
        </p>
        <form onSubmit={handleAdjustStock} className="form-stack">
          <div className="field">
            <label htmlFor="adj-delta">Quantity Delta (positive or negative integer)</label>
            <input
              id="adj-delta"
              type="number"
              required
              step={1}
              value={quantityDelta}
              onChange={(e) => setQuantityDelta(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="adj-reason">Adjustment Reason</label>
            <input
              id="adj-reason"
              type="text"
              required
              minLength={2}
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
            />
          </div>
          <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setStockTarget(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={adjusting}>
              {adjusting ? 'Applying...' : 'Apply Adjustment'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deactivateTarget !== null}
        title="Deactivate Product"
        message={`Deactivate ${deactivateTarget?.sku ?? ''} (${deactivateTarget?.name ?? ''})? It will no longer appear in the customer catalogue for new orders.`}
        confirmLabel="Deactivate"
        confirmVariant="danger"
        busy={deactivating}
        onConfirm={() => void confirmDeactivate()}
        onCancel={() => setDeactivateTarget(null)}
      />

      <ConfirmDialog
        open={cancelTarget !== null}
        title="Cancel Order"
        message={`Cancel Order #${cancelTarget?.id ?? ''}? Reserved product stock will be restored atomically.`}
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
