import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { adminApi, formatApiError, ordersApi } from '../api/client.ts';
import type {
  AuditLogRecord,
  Order,
  OrderStatusHistoryEntry,
  User,
  UserRole,
} from '../types/api.ts';
import { OrderDetailPanel } from './OrderDetailPanel.tsx';

interface AdminDashboardProps {
  currentUser: User;
}

export function AdminDashboard({ currentUser }: AdminDashboardProps) {
  const [tab, setTab] = useState<'users' | 'orders' | 'audit'>('users');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Users state
  const [users, setUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [roleFilter, setRoleFilter] = useState<'' | UserRole>('');
  const [activeFilter, setActiveFilter] = useState<'' | 'true' | 'false'>('');

  // Create wholesaler form
  const [wsName, setWsName] = useState('');
  const [wsEmail, setWsEmail] = useState('');
  const [wsPassword, setWsPassword] = useState('');
  const [creatingWs, setCreatingWs] = useState(false);

  // Orders state
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<{
    order: Order;
    statusHistory: OrderStatusHistoryEntry[];
  } | null>(null);

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [actionFilter, setActionFilter] = useState('');

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    setError(null);
    try {
      const data = await adminApi.listUsers({
        ...(roleFilter ? { role: roleFilter } : {}),
        ...(activeFilter ? { isActive: activeFilter === 'true' } : {}),
      });
      setUsers(data);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setUsersLoading(false);
    }
  }, [roleFilter, activeFilter]);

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

  const loadAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    setError(null);
    try {
      const res = await adminApi.listAuditLogs({
        ...(actionFilter.trim() ? { action: actionFilter.trim() } : {}),
        page: 1,
        limit: 50,
      });
      setAuditLogs(res.items);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setAuditLoading(false);
    }
  }, [actionFilter]);

  useEffect(() => {
    if (tab === 'users') {
      void loadUsers();
    } else if (tab === 'orders') {
      void loadOrders();
    } else {
      void loadAuditLogs();
    }
  }, [tab, loadUsers, loadOrders, loadAuditLogs]);

  async function handleCreateWholesaler(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (wsPassword.length < 12) {
      setError('Wholesaler password must be at least 12 characters.');
      return;
    }

    setCreatingWs(true);
    try {
      const created = await adminApi.createWholesaler({
        fullName: wsName.trim(),
        email: wsEmail.trim(),
        password: wsPassword,
      });
      setWsName('');
      setWsEmail('');
      setWsPassword('');
      setNotice(`Wholesaler account created for ${created.email}.`);
      await loadUsers();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setCreatingWs(false);
    }
  }

  async function handleToggleUserStatus(user: User) {
    setError(null);
    setNotice(null);
    try {
      const updated = await adminApi.updateUserStatus(user.id, !user.isActive);
      setNotice(`Account ${updated.email} is now ${updated.isActive ? 'active' : 'disabled'}.`);
      await loadUsers();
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
      <div className="tabs" role="tablist" aria-label="Admin sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'users'}
          className={`tab-btn ${tab === 'users' ? 'active' : ''}`}
          onClick={() => setTab('users')}
        >
          User Management
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'orders'}
          className={`tab-btn ${tab === 'orders' ? 'active' : ''}`}
          onClick={() => setTab('orders')}
        >
          All Orders
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'audit'}
          className={`tab-btn ${tab === 'audit' ? 'active' : ''}`}
          onClick={() => setTab('audit')}
        >
          Audit Logs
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

      {tab === 'users' && (
        <>
          <section className="card">
            <h2>Create Wholesaler Account</h2>
            <form onSubmit={handleCreateWholesaler} className="form-grid">
              <div className="field">
                <label htmlFor="ws-name">Full Name</label>
                <input
                  id="ws-name"
                  type="text"
                  required
                  minLength={2}
                  value={wsName}
                  onChange={(e) => setWsName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="ws-email">Email</label>
                <input
                  id="ws-email"
                  type="email"
                  required
                  value={wsEmail}
                  onChange={(e) => setWsEmail(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="ws-password">Temporary Password (12+ chars)</label>
                <input
                  id="ws-password"
                  type="password"
                  required
                  minLength={12}
                  value={wsPassword}
                  onChange={(e) => setWsPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={creatingWs}>
                {creatingWs ? 'Creating...' : 'Create Wholesaler'}
              </button>
            </form>
          </section>

          <section className="card">
            <div className="btn-row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <h2 style={{ margin: 0 }}>Users</h2>
              <div className="btn-row">
                <select
                  aria-label="Filter by role"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as '' | UserRole)}
                >
                  <option value="">All Roles</option>
                  <option value="ADMIN">ADMIN</option>
                  <option value="WHOLESALER">WHOLESALER</option>
                  <option value="CUSTOMER">CUSTOMER</option>
                </select>
                <select
                  aria-label="Filter by status"
                  value={activeFilter}
                  onChange={(e) => setActiveFilter(e.target.value as '' | 'true' | 'false')}
                >
                  <option value="">All Statuses</option>
                  <option value="true">Active</option>
                  <option value="false">Disabled</option>
                </select>
              </div>
            </div>

            {usersLoading ? (
              <p className="muted">Loading users...</p>
            ) : users.length === 0 ? (
              <p className="muted">No users match the selected filters.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Full Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => {
                      const isSelf = u.id === currentUser.id;
                      return (
                        <tr key={u.id}>
                          <td>#{u.id}</td>
                          <td>{u.fullName}</td>
                          <td>{u.email}</td>
                          <td>
                            <span className="badge">{u.role}</span>
                          </td>
                          <td>
                            <span className={`badge ${u.isActive ? 'badge-success' : 'badge-danger'}`}>
                              {u.isActive ? 'Active' : 'Disabled'}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className={`btn btn-sm ${u.isActive ? 'btn-danger' : 'btn-primary'}`}
                              disabled={isSelf && u.isActive}
                              onClick={() => void handleToggleUserStatus(u)}
                              title={isSelf ? 'You cannot deactivate your own account' : undefined}
                            >
                              {u.isActive ? 'Disable' : 'Enable'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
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
            <h2>All Platform Orders</h2>
            {ordersLoading ? (
              <p className="muted">Loading orders...</p>
            ) : orders.length === 0 ? (
              <p className="muted">No orders have been placed yet.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Order ID</th>
                      <th>Customer</th>
                      <th>Wholesaler ID</th>
                      <th>Status</th>
                      <th>Total</th>
                      <th>Created</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={o.id}>
                        <td>#{o.id}</td>
                        <td>{o.customer ? `${o.customer.fullName} (${o.customer.email})` : `#${o.customerId}`}</td>
                        <td>#{o.wholesalerId}</td>
                        <td>
                          <span className="badge">{o.status}</span>
                        </td>
                        <td>${o.totalAmount}</td>
                        <td>{new Date(o.createdAt).toLocaleString()}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => void handleViewOrder(o.id)}
                          >
                            View
                          </button>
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

      {tab === 'audit' && (
        <section className="card">
          <div className="btn-row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
            <h2 style={{ margin: 0 }}>Audit Logs</h2>
            <div className="btn-row">
              <input
                type="text"
                aria-label="Filter by action"
                placeholder="Filter action (e.g. ORDER_CREATED)"
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
              />
              <button type="button" className="btn btn-sm" onClick={() => void loadAuditLogs()}>
                Refresh
              </button>
            </div>
          </div>

          {auditLoading ? (
            <p className="muted">Loading audit logs...</p>
          ) : auditLogs.length === 0 ? (
            <p className="muted">No audit logs found.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Timestamp</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Metadata</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td>#{log.id}</td>
                      <td>{new Date(log.createdAt).toLocaleString()}</td>
                      <td>{log.actorUserId ? `#${log.actorUserId}` : 'System'}</td>
                      <td>
                        <span className="badge">{log.action}</span>
                      </td>
                      <td>
                        {log.entityType}
                        {log.entityId ? ` #${log.entityId}` : ''}
                      </td>
                      <td>
                        <code>{JSON.stringify(log.metadata)}</code>
                      </td>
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
