import { OrderFilters, type OrderQuery } from './OrderFilters.tsx';
import { ProductImage } from './ui/ProductImage.tsx';
import { ProductMediaManager } from './ui/ProductMediaManager.tsx';
import { ActivityChart } from './ActivityChart.tsx';
import { useAccountSummary } from './useAccountSummary.ts';
import { usePage } from './ui/usePage.ts';
import { AccountPage } from './AccountPage.tsx';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { formatApiError, ordersApi, productsApi, wholesalerApi } from '../api/client.ts';
import { formatCurrency } from '../utils/currency.ts';
import type {
  CustomerSummary,
  Order,
  OrderStatusHistoryEntry,
  Product,
  ProductImageRecord,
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
import { getOrderStatusVariant } from '../utils/orderStatus.ts';
import { StatusBadge } from './ui/StatusBadge.tsx';

type WholesalerNav =
  'overview' | 'products' | 'inventory' | 'orders' | 'customers' | 'movements' | 'account';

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
  { id: 'movements', label: 'Movements' },
];

const PAGE_TITLES: Record<WholesalerNav, string> = {
  account: 'Account settings',
  overview: 'Overview',
  products: 'Products',
  inventory: 'Inventory',
  orders: 'Incoming orders',
  customers: 'Customers',
  movements: 'Stock movements',
};

function getStockBadge(qty: number) {
  if (qty <= 0) return <StatusBadge label="Out of Stock (0)" variant="danger" />;
  if (qty <= LOW_STOCK_THRESHOLD) return <StatusBadge label={`Low (${qty})`} variant="warning" />;
  return <StatusBadge label={`In Stock (${qty})`} variant="success" />;
}

const PAGES = Object.keys(PAGE_TITLES) as WholesalerNav[];

export function WholesalerDashboard({ currentUser, onLogout }: WholesalerDashboardProps) {
  const [activeNav, setActiveNav] = usePage(PAGES, 'overview');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Products
  const [products, setProducts] = useState<Product[]>([]);
  const [filter, setFilter] = useState('');
  const [stockView, setStockView] = useState('');
  const [productPage, setProductPage] = useState(1);
  const [category, setCategory] = useState('');
  const [productSort, setProductSort] = useState('sku');
  const [customerSearch, setCustomerSearch] = useState('');
  const [productsTotal, setProductsTotal] = useState(0);
  const [productsLoading, setProductsLoading] = useState(false);

  // Create product modal
  const [createOpen, setCreateOpen] = useState(false);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [initialStock, setInitialStock] = useState('0');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [pendingCoverIndex, setPendingCoverIndex] = useState(0);
  const [creatingProduct, setCreatingProduct] = useState(false);

  // Edit product modal
  const [managed, setManaged] = useState<Product | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editImages, setEditImages] = useState<ProductImageRecord[]>([]);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const { data: accountSummary } = useAccountSummary();

  // Deactivate confirm
  const [archived, setArchived] = useState(false);
  const [archivePage, setArchivePage] = useState(1);
  const [archiveData, setArchiveData] = useState<{ items: Product[]; total: number }>({
    items: [],
    total: 0,
  });
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveRefresh, setArchiveRefresh] = useState(0);
  const [activateTarget, setActivateTarget] = useState<Product | null>(null);
  const [formCategory, setFormCategory] = useState('General');
  useEffect(() => {
    if (!archived || activeNav !== 'products') return;
    let live = true;
    setArchiveLoading(true);
    productsApi
      .archived(archivePage)
      .then((data) => {
        if (live) {
          setArchiveData(data);
          if (!data.items.length && archivePage > 1) setArchivePage(archivePage - 1);
        }
      })
      .catch((err) => {
        if (live) setError(formatApiError(err));
      })
      .finally(() => {
        if (live) setArchiveLoading(false);
      });
    return () => {
      live = false;
    };
  }, [archived, archivePage, archiveRefresh, activeNav]);
  async function activate() {
    if (!activateTarget || deactivating) return;
    setDeactivating(true);
    try {
      await productsApi.activate(activateTarget.id);
      setNotice('Product activated');
      setActivateTarget(null);
      setArchiveRefresh((n) => n + 1);
      await loadProducts();
    } catch (err) {
      setError(formatApiError(err));
      setActivateTarget(null);
    } finally {
      setDeactivating(false);
    }
  }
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
  const [orderQuery, setOrderQuery] = useState<OrderQuery>({});
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<{
    order: Order;
    statusHistory: OrderStatusHistoryEntry[];
  } | null>(null);
  const [transition, setTransition] = useState<{
    id: string;
    status: 'CONFIRMED' | 'SHIPPED' | 'DELIVERED';
  } | null>(null);
  const [transitionBusy, setTransitionBusy] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Customers
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [customersLoading, setCustomersLoading] = useState(false);

  const productsSeq = useRef(0);
  const ordersSeq = useRef(0);
  const customersSeq = useRef(0);
  const movementsSeq = useRef(0);

  const loadProducts = useCallback(async () => {
    const seq = ++productsSeq.current;
    setProductsLoading(true);
    try {
      const res = await productsApi.list({
        wholesalerId: currentUser.id,
        page: 1,
        limit: 100,
      });
      const items = [...res.items];
      for (let page = 2; items.length < res.total; page++) {
        const batch = await productsApi.list({ wholesalerId: currentUser.id, page, limit: 100 });
        if (!batch.items.length) break;
        items.push(...batch.items);
      }
      if (seq !== productsSeq.current) return;
      setProducts(items);
      setProductsTotal(res.total);
      if (res.items.length > 0) {
        setSelectedMovementProductId((prev) => prev || res.items[0]!.id);
      }
    } catch (err) {
      if (seq === productsSeq.current) setError(formatApiError(err));
    } finally {
      if (seq === productsSeq.current) setProductsLoading(false);
    }
  }, [currentUser.id]);

  const loadOrders = useCallback(
    async (page = ordersPage) => {
      const seq = ++ordersSeq.current;
      setOrdersLoading(true);
      try {
        const res = await ordersApi.list({
          ...(activeNav === 'orders' ? orderQuery : {}),
          page,
          limit: 15,
        });
        if (seq !== ordersSeq.current) return;
        setOrders(res.items);
        setOrdersTotal(res.total);
      } catch (err) {
        if (seq === ordersSeq.current) setError(formatApiError(err));
      } finally {
        if (seq === ordersSeq.current) setOrdersLoading(false);
      }
    },
    [ordersPage, orderQuery, activeNav],
  );

  const loadCustomers = useCallback(async () => {
    const seq = ++customersSeq.current;
    setCustomersLoading(true);
    try {
      const data = await wholesalerApi.listCustomers();
      if (seq !== customersSeq.current) return;
      setCustomers(data);
    } catch (err) {
      if (seq === customersSeq.current) setError(formatApiError(err));
    } finally {
      if (seq === customersSeq.current) setCustomersLoading(false);
    }
  }, []);

  const loadMovements = useCallback(
    async (productId: string, page = movementsPage) => {
      if (!productId) return;
      const seq = ++movementsSeq.current;
      setMovementsLoading(true);
      try {
        const res = await productsApi.listStockMovements(productId, page, 20);
        if (seq !== movementsSeq.current) return;
        setMovements(res.items);
        setMovementsTotal(res.total);
      } catch (err) {
        if (seq === movementsSeq.current) setError(formatApiError(err));
      } finally {
        if (seq === movementsSeq.current) setMovementsLoading(false);
      }
    },
    [movementsPage],
  );

  useEffect(() => {
    setError(null);
    if (activeNav === 'overview') {
      void loadProducts();
      void loadOrders(1);
      void loadCustomers();
    } else if (activeNav === 'products' || activeNav === 'inventory' || activeNav === 'movements') {
      void loadProducts();
    } else if (activeNav === 'orders') {
      void loadOrders(ordersPage);
    } else if (activeNav === 'customers') {
      void loadCustomers();
    }
  }, [activeNav, ordersPage, loadProducts, loadOrders, loadCustomers]);

  useEffect(() => {
    if (activeNav === 'movements' && selectedMovementProductId) {
      void loadMovements(selectedMovementProductId, movementsPage);
    }
  }, [activeNav, selectedMovementProductId, movementsPage, loadMovements]);

  async function handleCreateProduct(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setCreatingProduct(true);
    try {
      const created = await productsApi.create({
        category: formCategory,
        sku: sku.trim(),
        name: name.trim(),
        description: description.trim(),
        price: price.trim(),
        initialStock: Number(initialStock),
      });
      if (pendingFiles.length > 0) {
        try {
          const uploaded = await productsApi.uploadImages(created.id, pendingFiles);
          const chosen = uploaded[pendingCoverIndex];
          if (chosen && !chosen.isCover) {
            await productsApi.setCoverImage(created.id, chosen.id);
          }
        } catch (imgErr) {
          setError(`Product ${created.sku} created, but image upload failed: ${formatApiError(imgErr)}`);
        }
      }
      setSku('');
      setName('');
      setDescription('');
      setPrice('');
      setInitialStock('0');
      setPendingFiles([]);
      setPendingCoverIndex(0);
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
    setFormCategory(p.category ?? 'General');
    setEditingProduct(p);
    setEditName(p.name);
    setEditDescription(p.description);
    setEditPrice(p.price);
    setEditImages(p.images ?? []);
    setError(null);
    void productsApi
      .getById(p.id)
      .then((full) => {
        setEditImages(full.images ?? []);
      })
      .catch(() => {
        // Keep existing state if detail fetch fails
      });
  }

  async function handleEditUploadFiles(files: File[]) {
    if (!editingProduct) return;
    setMediaBusy(true);
    setError(null);
    try {
      const images = await productsApi.uploadImages(editingProduct.id, files);
      setEditImages(images);
      await loadProducts();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setMediaBusy(false);
    }
  }

  async function handleEditSetCover(imageId: string) {
    if (!editingProduct) return;
    setMediaBusy(true);
    setError(null);
    try {
      const images = await productsApi.setCoverImage(editingProduct.id, imageId);
      setEditImages(images);
      await loadProducts();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setMediaBusy(false);
    }
  }

  async function handleEditDeleteImage(imageId: string) {
    if (!editingProduct) return;
    setMediaBusy(true);
    setError(null);
    try {
      const images = await productsApi.deleteImage(editingProduct.id, imageId);
      setEditImages(images);
      await loadProducts();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setMediaBusy(false);
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingProduct) return;
    setError(null);
    setNotice(null);
    setSavingEdit(true);
    try {
      const updated = await productsApi.update(editingProduct.id, {
        category: formCategory,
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

  const filteredProducts = products
    .filter(
      (p) =>
        (p.name + ' ' + p.sku).toLowerCase().includes(filter.toLowerCase()) &&
        (!category || p.category === category) &&
        (!stockView ||
          (stockView === 'out' ? p.stockQuantity === 0 : p.stockQuantity <= LOW_STOCK_THRESHOLD)),
    )
    .sort((a, b) =>
      productSort === 'price'
        ? Number(a.price) - Number(b.price)
        : productSort === 'quantity'
          ? a.stockQuantity - b.stockQuantity
          : a.sku.localeCompare(b.sku),
    );
  const currentProductPage = Math.min(
    productPage,
    Math.max(1, Math.ceil(filteredProducts.length / 12)),
  );
  const visibleProducts = filteredProducts.slice(
    (currentProductPage - 1) * 12,
    currentProductPage * 12,
  );
  const productFilters = (
    <div className="filters">
      <input
        type="search"
        aria-label="Search inventory"
        placeholder="Search name or SKU"
        value={filter}
        onChange={(e) => {
          setFilter(e.target.value);
          setProductPage(1);
        }}
      />
      <select
        aria-label="Product category"
        value={category}
        onChange={(e) => {
          setCategory(e.target.value);
          setProductPage(1);
        }}
      >
        <option value="">All categories</option>
        {Array.from(new Set(products.map((p) => p.category ?? 'General')))
          .sort()
          .map((c) => (
            <option key={c}>{c}</option>
          ))}
      </select>
      <select
        aria-label="Stock level"
        value={stockView}
        onChange={(e) => {
          setStockView(e.target.value);
          setProductPage(1);
        }}
      >
        <option value="">All stock levels</option>
        <option value="low">Low or empty</option>
        <option value="out">Out of stock</option>
      </select>
      <select
        aria-label="Sort products"
        value={productSort}
        onChange={(e) => setProductSort(e.target.value)}
      >
        <option value="sku">SKU order</option>
        <option value="price">Lowest price</option>
        <option value="quantity">Lowest stock</option>
      </select>
    </div>
  );
  const productPager = (
    <Pagination
      page={currentProductPage}
      total={filteredProducts.length}
      limit={12}
      onPageChange={setProductPage}
    />
  );
  const lowStockProducts = products.filter((p) => p.stockQuantity <= LOW_STOCK_THRESHOLD);
  const outOfStockCount = products.filter((p) => p.stockQuantity === 0).length;

  const productColumns: TableColumn<Product>[] = [
    { key: 'sku', header: 'SKU', render: (p) => <code>{p.sku}</code> },
    {
      key: 'name',
      header: 'Product',
      render: (p) => (
        <div className="item-name">
          <ProductImage product={p} />
          <span>
            <strong>{p.name}</strong>
            <small>{p.category}</small>
          </span>
        </div>
      ),
    },
    { key: 'price', header: 'Unit price (NPR)', render: (p) => formatCurrency(p.price) },
    { key: 'stock', header: 'Stock', render: (p) => getStockBadge(p.stockQuantity) },
    {
      key: 'actions',
      header: 'Actions',
      render: (p) => (
        <button className="btn btn-sm" onClick={() => setManaged(p)}>
          Manage
        </button>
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
        <button type="button" className="btn btn-sm" onClick={() => setStockTarget(p)}>
          Adjust stock
        </button>
      ),
    },
  ];

  const orderColumns: TableColumn<Order>[] = [
    { key: 'id', header: 'Order', render: (o) => `#${o.id}` },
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
              onClick={() => setTransition({ id: o.id, status: 'CONFIRMED' })}
            >
              Confirm
            </button>
          )}
          {o.status === 'CONFIRMED' && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => setTransition({ id: o.id, status: 'SHIPPED' })}
            >
              Ship
            </button>
          )}
          {o.status === 'SHIPPED' && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => setTransition({ id: o.id, status: 'DELIVERED' })}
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
    { key: 'name', header: 'Full name', render: (c) => <strong>{c.fullName}</strong> },
    { key: 'email', header: 'Email', render: (c) => c.email },
  ];

  return (
    <AppShell
      user={currentUser}
      navItems={NAV_ITEMS}
      activeNav={activeNav}
      onNavChange={(id) => setActiveNav(id as WholesalerNav)}
      pageTitle={PAGE_TITLES[activeNav]}
      onLogout={onLogout}
    >
      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {notice && <AlertBanner type="success" message={notice} onDismiss={() => setNotice(null)} />}

      {activeNav === 'account' && <AccountPage user={currentUser} onLogout={onLogout} />}
      {activeNav === 'overview' && (
        <>
          <div className="overview-welcome">
            <div>
              <p className="overview-subtitle">
                Welcome back, {currentUser.fullName}. Monitor inventory health, supplier orders, and
                restock priorities.
              </p>
            </div>
            <div className="btn-row">
              <button type="button" className="btn btn-sm" onClick={() => setActiveNav('orders')}>
                View orders
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setFormCategory('General');
                  setCreateOpen(true);
                }}
              >
                + Add product
              </button>
            </div>
          </div>

          <div className="kpi-grid kpi-grid-6">
            <div className="kpi-card">
              <div className="kpi-label">Active products</div>
              <div className="kpi-value">{productsLoading ? '—' : productsTotal}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Available stock</div>
              <div className="kpi-value">
                {productsLoading ? '—' : products.reduce((sum, p) => sum + p.stockQuantity, 0)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Low stock (&le; {LOW_STOCK_THRESHOLD})</div>
              <div className="kpi-value">{productsLoading ? '—' : lowStockProducts.length}</div>
              <div className="kpi-note">{outOfStockCount} out of stock</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Pending orders</div>
              <div className="kpi-value">
                {accountSummary ? accountSummary.orders.pending : ordersLoading ? '—' : 0}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Delivered orders</div>
              <div className="kpi-value">
                {accountSummary ? accountSummary.orders.delivered : ordersLoading ? '—' : 0}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Delivered value</div>
              <div className="kpi-value kpi-value-sm">
                {accountSummary ? formatCurrency(accountSummary.orders.value) : '—'}
              </div>
            </div>
          </div>

          <div className="overview-spread">
            <ActivityChart />
            <section className="summary-list">
              <h2>Order status distribution</h2>
              {accountSummary ? (
                <div className="distribution-list">
                  {[
                    { label: 'Pending', count: accountSummary.orders.pending },
                    { label: 'Confirmed', count: accountSummary.orders.confirmed },
                    { label: 'Shipped', count: accountSummary.orders.shipped },
                    { label: 'Delivered', count: accountSummary.orders.delivered },
                    { label: 'Cancelled', count: accountSummary.orders.cancelled },
                  ].map((row) => {
                    const total = Math.max(1, accountSummary.orders.count);
                    return (
                      <div key={row.label} className="dist-row">
                        <div className="dist-meta">
                          <span>{row.label}</span>
                          <strong>{row.count}</strong>
                        </div>
                        <div className="dist-track">
                          <div
                            className="dist-fill"
                            style={{ width: `${Math.round((row.count / total) * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="muted">Loading order distribution…</p>
              )}
              <button className="text-button" onClick={() => setActiveNav('orders')}>
                Manage incoming orders
              </button>
            </section>
          </div>

          <div className="overview-spread" style={{ marginTop: 28 }}>
            <section className="surface">
              <div className="surface-header">
                <h2>Recent orders</h2>
                <button type="button" className="btn btn-sm" onClick={() => setActiveNav('orders')}>
                  All orders
                </button>
              </div>
              <DataTable
                columns={orderColumns.slice(0, 4)}
                rows={orders.slice(0, 5)}
                rowKey={(o) => o.id}
                loading={ordersLoading}
                emptyMessage="No incoming orders yet."
              />
            </section>
            <section className="summary-list">
              <h2>Stock availability</h2>
              <div>
                <span>In stock SKUs</span>
                <strong>
                  {productsLoading
                    ? '—'
                    : products.filter((p) => p.stockQuantity > LOW_STOCK_THRESHOLD).length}
                </strong>
              </div>
              <div>
                <span>Low stock SKUs</span>
                <strong>{productsLoading ? '—' : lowStockProducts.length}</strong>
              </div>
              <div>
                <span>Out of stock</span>
                <strong>{productsLoading ? '—' : outOfStockCount}</strong>
              </div>
              <div>
                <span>Active customers</span>
                <strong>{customersLoading ? '—' : customers.length}</strong>
              </div>
              <button className="text-button" onClick={() => setActiveNav('inventory')}>
                Open inventory
              </button>
            </section>
          </div>

          <section className="surface">
            <div className="surface-header">
              <h2>Reorder list</h2>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setActiveNav('inventory')}
              >
                View inventory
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
            <span className="muted">
              {(archived ? archiveData.total : productsTotal)}{' '}
              {(archived ? archiveData.total : productsTotal) === 1 ? 'product' : 'products'}
            </span>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setFormCategory('General');
                setCreateOpen(true);
              }}
            >
              + Add product
            </button>
          </div>
          <div className="category-nav" aria-label="Product status">
            <button aria-pressed={!archived} onClick={() => setArchived(false)}>
              Active
            </button>
            <button
              aria-pressed={archived}
              onClick={() => {
                setArchived(true);
                setArchivePage(1);
              }}
            >
              Inactive
            </button>
          </div>
          {archived ? (
            <>
              <DataTable
                columns={[
                  ...productColumns.filter((c) => c.key !== 'actions'),
                  {
                    key: 'actions',
                    header: 'Actions',
                    render: (p) => (
                      <button className="btn" onClick={() => setActivateTarget(p)}>
                        Activate
                      </button>
                    ),
                  },
                ]}
                rows={archiveData.items}
                rowKey={(p) => p.id}
                loading={archiveLoading}
                emptyMessage="No inactive products"
              />
              <Pagination
                page={archivePage}
                limit={12}
                total={archiveData.total}
                onPageChange={setArchivePage}
              />
            </>
          ) : (
            <>
              {productFilters}
              <DataTable
                columns={productColumns}
                rows={visibleProducts}
                rowKey={(p) => p.id}
                loading={productsLoading}
                emptyMessage="No active products yet. Click '+ Add product' to create one."
              />
              {productPager}
            </>
          )}
        </section>
      )}

      {activeNav === 'inventory' && (
        <section className="surface">
          <div className="surface-header">
            <span className="muted">
              {productsTotal} active {productsTotal === 1 ? 'product' : 'products'}
            </span>
            <button type="button" className="btn btn-sm" onClick={() => void loadProducts()}>
              Refresh
            </button>
          </div>
          {productFilters}
          <DataTable
            columns={inventoryColumns}
            rows={visibleProducts}
            rowKey={(p) => p.id}
            loading={productsLoading}
            emptyMessage="No active products found."
          />
          {productPager}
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
            <span className="muted">
              {customers.length} {customers.length === 1 ? 'customer' : 'customers'}
            </span>
            <input
              type="search"
              aria-label="Search customers"
              placeholder="Search name or email"
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
            />
          </div>
          <DataTable
            columns={customerColumns}
            rows={customers.filter((c) =>
              (c.fullName + ' ' + c.email).toLowerCase().includes(customerSearch.toLowerCase()),
            )}
            rowKey={(c) => c.id}
            loading={customersLoading}
            emptyMessage="No customers have ordered from you yet."
          />
        </section>
      )}

      {activeNav === 'movements' && (
        <section className="surface">
          <div className="surface-header">
            <span className="muted">
              {movementsTotal} {movementsTotal === 1 ? 'movement' : 'movements'}
            </span>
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

      <Modal
        open={!!managed}
        title={managed?.name ?? 'Manage product'}
        onClose={() => setManaged(null)}
        maxWidth={400}
      >
        {managed && (
          <div className="product-actions">
            <code>{managed.sku}</code>
            <p>
              {managed.stockQuantity} units · {formatCurrency(managed.price)}
            </p>
            <button
              className="btn"
              onClick={() => {
                openEditModal(managed);
                setManaged(null);
              }}
            >
              Edit
            </button>
            <button
              className="btn"
              onClick={() => {
                setStockTarget(managed);
                setManaged(null);
              }}
            >
              Adjust stock
            </button>
            <button
              className="btn"
              onClick={() => {
                setSelectedMovementProductId(managed.id);
                setMovementsPage(1);
                setManaged(null);
                setActiveNav('movements');
              }}
            >
              Stock history
            </button>
            <button
              className="btn btn-danger"
              onClick={() => {
                setDeactivateTarget(managed);
                setManaged(null);
              }}
            >
              Deactivate
            </button>
          </div>
        )}
      </Modal>
      <Modal
        open={createOpen}
        title="Add New Product"
        onClose={() => {
          if (!creatingProduct) setCreateOpen(false);
        }}
        maxWidth={680}
      >
        {error && <AlertBanner type="error" message={error} />}
        <form onSubmit={handleCreateProduct} className="form-stack">
          <div className="form-section-title">Product media</div>
          <ProductMediaManager
            pendingFiles={pendingFiles}
            pendingCoverIndex={pendingCoverIndex}
            busy={creatingProduct}
            onAddFiles={(files) => setPendingFiles((prev) => [...prev, ...files].slice(0, 5))}
            onRemovePending={(idx) => {
              setPendingFiles((prev) => prev.filter((_, i) => i !== idx));
              setPendingCoverIndex((prev) => (prev === idx ? 0 : prev > idx ? prev - 1 : prev));
            }}
            onSelectPendingCover={setPendingCoverIndex}
          />

          <div className="form-section-title">General information</div>
          <div className="product-form-grid">
            <div className="field">
              <label htmlFor="prod-name">Product Name *</label>
              <input
                id="prod-name"
                type="text"
                required
                minLength={2}
                placeholder="e.g. Wireless Mechanical Keyboard"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="prod-sku">SKU *</label>
              <input
                id="prod-sku"
                type="text"
                required
                placeholder="e.g. KB-101"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="prod-category">Category</label>
              <select
                id="prod-category"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
              >
                {[
                  'General',
                  'Accessories',
                  'Audio',
                  'Computers',
                  'Displays',
                  'Networking',
                  'Office',
                  'Storage',
                ].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="field product-form-span">
              <label htmlFor="prod-desc">Description</label>
              <textarea
                id="prod-desc"
                rows={2}
                placeholder="Key specifications, materials, or packaging details"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>

          <div className="form-section-title">Pricing and inventory</div>
          <div className="product-form-grid">
            <div className="field">
              <label htmlFor="prod-price">Unit price (NPR) *</label>
              <input
                id="prod-price"
                type="text"
                required
                placeholder="0.00"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="prod-stock">Initial Stock *</label>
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
          </div>

          <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
            <button
              type="button"
              className="btn"
              disabled={creatingProduct}
              onClick={() => setCreateOpen(false)}
            >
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
        onClose={() => {
          if (!savingEdit && !mediaBusy) setEditingProduct(null);
        }}
        maxWidth={680}
      >
        {error && <AlertBanner type="error" message={error} />}
        <form onSubmit={handleSaveEdit} className="form-stack">
          <div className="form-section-title">Product media</div>
          <ProductMediaManager
            existingImages={editImages}
            busy={mediaBusy || savingEdit}
            onAddFiles={handleEditUploadFiles}
            onSetExistingCover={handleEditSetCover}
            onDeleteExisting={handleEditDeleteImage}
          />

          <div className="form-section-title">General information</div>
          <div className="product-form-grid">
            <div className="field">
              <label htmlFor="edit-name">Product Name *</label>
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
              <label htmlFor="edit-category">Category</label>
              <select
                id="edit-category"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
              >
                {[
                  'General',
                  'Accessories',
                  'Audio',
                  'Computers',
                  'Displays',
                  'Networking',
                  'Office',
                  'Storage',
                ].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="field product-form-span">
              <label htmlFor="edit-desc">Description</label>
              <textarea
                id="edit-desc"
                rows={2}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
              />
            </div>
          </div>

          <div className="form-section-title">Pricing and inventory</div>
          <div className="product-form-grid">
            <div className="field">
              <label htmlFor="edit-price">Unit price (NPR) *</label>
              <input
                id="edit-price"
                type="text"
                required
                value={editPrice}
                onChange={(e) => setEditPrice(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Current Stock</label>
              <input type="text" readOnly value={`${editingProduct?.stockQuantity ?? 0} units`} />
              <small className="muted">Use Adjust stock to record inventory changes.</small>
            </div>
          </div>

          <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
            <button
              type="button"
              className="btn"
              disabled={savingEdit || mediaBusy}
              onClick={() => setEditingProduct(null)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={savingEdit || mediaBusy}>
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={stockTarget !== null}
        title={`Adjust stock — ${stockTarget?.sku ?? ''}`}
        onClose={() => setStockTarget(null)}
      >
        <p className="muted" style={{ marginTop: 0 }}>
          Current stock: <strong>{stockTarget?.stockQuantity ?? 0}</strong>
        </p>
        {error && <AlertBanner type="error" message={error} />}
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
        open={!!transition}
        title="Update order status"
        message={'Mark order #' + transition?.id + ' as ' + transition?.status.toLowerCase() + '?'}
        confirmLabel="Update status"
        busy={transitionBusy}
        onConfirm={async () => {
          if (!transition || transitionBusy) return;
          setTransitionBusy(true);
          try {
            await handleOrderTransition(transition.id, transition.status);
            setTransition(null);
          } finally {
            setTransitionBusy(false);
          }
        }}
        onCancel={() => setTransition(null)}
      />
      <ConfirmDialog
        open={!!activateTarget}
        title="Activate product"
        message={'List ' + activateTarget?.name + ' in the catalogue again?'}
        onCancel={() => setActivateTarget(null)}
        onConfirm={() => void activate()}
        busy={deactivating}
        confirmLabel="Activate"
      />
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
