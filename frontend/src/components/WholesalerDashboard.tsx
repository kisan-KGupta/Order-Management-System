import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatApiError, ordersApi, productsApi, wholesalerApi } from '../api/client.ts';
import type {
  CustomerSummary,
  Order,
  OrderStatusHistoryEntry,
  Product,
  StockMovement,
  User,
} from '../types/api.ts';
import { OrderDetailPanel } from './OrderDetailPanel.tsx';

interface WholesalerDashboardProps {
  currentUser: User;
}

export function WholesalerDashboard({ currentUser }: WholesalerDashboardProps) {
  const [tab, setTab] = useState<'inventory' | 'orders' | 'customers'>('inventory');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Products
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [initialStock, setInitialStock] = useState('0');
  const [creatingProduct, setCreatingProduct] = useState(false);

  // Edit product
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPrice, setEditPrice] = useState('');

  // Stock adjustment & movements
  const [stockTarget, setStockTarget] = useState<Product | null>(null);
  const [quantityDelta, setQuantityDelta] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [movementsProduct, setMovementsProduct] = useState<Product | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [movementsLoading, setMovementsLoading] = useState(false);

  // Orders & customers
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<{
    order: Order;
    statusHistory: OrderStatusHistoryEntry[];
  } | null>(null);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [customersLoading, setCustomersLoading] = useState(false);

  const loadProducts = useCallback(async () => {
    setProductsLoading(true);
    setError(null);
    try {
      const res = await productsApi.list({
        wholesalerId: currentUser.id,
        page: 1,
        limit: 100,
      });
      setProducts(res.items);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setProductsLoading(false);
    }
  }, [currentUser.id]);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    setError(null);
    try {
      const res = await ordersApi.list({ page: 1, limit: 50 });
      setOrders(res.items);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  const loadCustomers = useCallback(async () => {
    setCustomersLoading(true);
    setError(null);
    try {
      const data = await wholesalerApi.listCustomers();
      setCustomers(data);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setCustomersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'inventory') {
      void loadProducts();
    } else if (tab === 'orders') {
      void loadOrders();
    } else {
      void loadCustomers();
    }
  }, [tab, loadProducts, loadOrders, loadCustomers]);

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
      setNotice(`Created product ${created.sku} (${created.name}).`);
      await loadProducts();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setCreatingProduct(false);
    }
  }

  function startEdit(p: Product) {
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
    }
  }

  async function handleDeactivateProduct(p: Product) {
    setError(null);
    setNotice(null);
    try {
      await productsApi.deactivate(p.id);
      if (movementsProduct?.id === p.id) {
        setMovementsProduct(null);
      }
      setNotice(`Deactivated product ${p.sku}.`);
      await loadProducts();
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function handleAdjustStock(e: FormEvent) {
    e.preventDefault();
    if (!stockTarget) return;
    setError(null);
    setNotice(null);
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
      if (movementsProduct?.id === res.product.id) {
        await handleViewMovements(res.product);
      }
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function handleViewMovements(p: Product) {
    setMovementsProduct(p);
    setMovementsLoading(true);
    setError(null);
    try {
      const res = await productsApi.listStockMovements(p.id, 1, 50);
      setMovements(res.items);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setMovementsLoading(false);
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
      await loadOrders();
      if (selectedOrder?.order.id === orderId) {
        const detail = await ordersApi.getById(orderId);
        setSelectedOrder(detail);
      }
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function handleCancelOrder(orderId: string) {
    setError(null);
    setNotice(null);
    try {
      await ordersApi.cancel(orderId, 'Cancelled by wholesaler');
      setNotice(`Order #${orderId} cancelled and stock restored.`);
      await loadOrders();
      if (selectedOrder?.order.id === orderId) {
        const detail = await ordersApi.getById(orderId);
        setSelectedOrder(detail);
      }
    } catch (err) {
      setError(formatApiError(err));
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

  return (
    <div>
      <div className="tabs" role="tablist" aria-label="Wholesaler sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'inventory'}
          className={`tab-btn ${tab === 'inventory' ? 'active' : ''}`}
          onClick={() => setTab('inventory')}
        >
          Products &amp; Inventory
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'orders'}
          className={`tab-btn ${tab === 'orders' ? 'active' : ''}`}
          onClick={() => setTab('orders')}
        >
          Incoming Orders
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'customers'}
          className={`tab-btn ${tab === 'customers' ? 'active' : ''}`}
          onClick={() => setTab('customers')}
        >
          Associated Customers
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

      {tab === 'inventory' && (
        <>
          <section className="card">
            <h2>Add New Product</h2>
            <form onSubmit={handleCreateProduct} className="form-grid">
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
                <label htmlFor="prod-name">Name</label>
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
                <label htmlFor="prod-price">Unit Price ($)</label>
                <input
                  id="prod-price"
                  type="text"
                  required
                  placeholder="19.99"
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
                <input
                  id="prod-desc"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={creatingProduct}>
                {creatingProduct ? 'Creating...' : 'Create Product'}
              </button>
            </form>
          </section>

          {editingProduct && (
            <section className="card">
              <h3>Edit Product ({editingProduct.sku})</h3>
              <form onSubmit={handleSaveEdit} className="form-grid">
                <div className="field">
                  <label htmlFor="edit-name">Name</label>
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
                  <label htmlFor="edit-price">Unit Price ($)</label>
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
                  <input
                    id="edit-desc"
                    type="text"
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                  />
                </div>
                <div className="btn-row">
                  <button type="submit" className="btn btn-primary">
                    Save Changes
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setEditingProduct(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          )}

          {stockTarget && (
            <section className="card">
              <h3>
                Adjust Stock — {stockTarget.sku} (Current: {stockTarget.stockQuantity})
              </h3>
              <form onSubmit={handleAdjustStock} className="form-grid">
                <div className="field">
                  <label htmlFor="adj-delta">Quantity Delta (e.g. 25 or -5)</label>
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
                  <label htmlFor="adj-reason">Reason</label>
                  <input
                    id="adj-reason"
                    type="text"
                    required
                    minLength={2}
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                  />
                </div>
                <div className="btn-row">
                  <button type="submit" className="btn btn-primary">
                    Apply Adjustment
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setStockTarget(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          )}

          <section className="card">
            <h2>My Products</h2>
            {productsLoading ? (
              <p className="muted">Loading products...</p>
            ) : products.length === 0 ? (
              <p className="muted">No active products yet. Add your first product above.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Name</th>
                      <th>Price</th>
                      <th>Stock</th>
                      <th>Actions</th>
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
                        <td>${p.price}</td>
                        <td>{p.stockQuantity}</td>
                        <td>
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => startEdit(p)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setStockTarget(p)}
                            >
                              Adjust Stock
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => void handleViewMovements(p)}
                            >
                              History
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => void handleDeactivateProduct(p)}
                            >
                              Deactivate
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {movementsProduct && (
            <section className="card">
              <div className="btn-row" style={{ justifyContent: 'space-between' }}>
                <h3>Stock Movement History — {movementsProduct.sku}</h3>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setMovementsProduct(null)}
                >
                  Close
                </button>
              </div>
              {movementsLoading ? (
                <p className="muted">Loading movement history...</p>
              ) : movements.length === 0 ? (
                <p className="muted">No stock movements recorded for this product.</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Type</th>
                        <th>Delta</th>
                        <th>Balance After</th>
                        <th>Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movements.map((m) => (
                        <tr key={m.id}>
                          <td>{new Date(m.createdAt).toLocaleString()}</td>
                          <td>
                            <span className="badge">{m.movementType}</span>
                          </td>
                          <td>{m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}</td>
                          <td>{m.balanceAfter}</td>
                          <td>{m.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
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
            <h2>Incoming Orders</h2>
            {ordersLoading ? (
              <p className="muted">Loading orders...</p>
            ) : orders.length === 0 ? (
              <p className="muted">No orders received yet.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Order ID</th>
                      <th>Customer</th>
                      <th>Status</th>
                      <th>Total</th>
                      <th>Created</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={o.id}>
                        <td>#{o.id}</td>
                        <td>
                          {o.customer
                            ? `${o.customer.fullName} (${o.customer.email})`
                            : `#${o.customerId}`}
                        </td>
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
                                Mark Delivered
                              </button>
                            )}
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

      {tab === 'customers' && (
        <section className="card">
          <h2>Associated Customers</h2>
          <p className="muted">Customers who have placed at least one order for your products.</p>
          {customersLoading ? (
            <p className="muted">Loading customers...</p>
          ) : customers.length === 0 ? (
            <p className="muted">No customers have ordered from you yet.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Customer ID</th>
                    <th>Full Name</th>
                    <th>Email</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c) => (
                    <tr key={c.id}>
                      <td>#{c.id}</td>
                      <td>{c.fullName}</td>
                      <td>{c.email}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
