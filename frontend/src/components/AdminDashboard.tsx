import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { adminApi, formatApiError, ordersApi } from '../api/client.ts';
import { formatCurrency } from '../utils/currency.ts';
import type {
  AuditLogRecord,
  Order,
  OrderStatusHistoryEntry,
  User,
  UserRole,
} from '../types/api.ts';
import { OrderDetailPanel } from './OrderDetailPanel.tsx';
import { AlertBanner } from './ui/AlertBanner.tsx';
import { AppShell, type NavItem } from './ui/AppShell.tsx';
import { ConfirmDialog } from './ui/ConfirmDialog.tsx';
import { DataTable, type TableColumn } from './ui/DataTable.tsx';
import { Modal } from './ui/Modal.tsx';
import { Pagination } from './ui/Pagination.tsx';
import { getOrderStatusVariant, StatusBadge } from './ui/StatusBadge.tsx';

type AdminNav = 'overview' | 'users' | 'orders' | 'audit';

interface AdminDashboardProps {
  currentUser: User;
  onLogout: () => void;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'users', label: 'User Management' },
  { id: 'orders', label: 'All Orders' },
  { id: 'audit', label: 'Audit Logs' },
];

const PAGE_TITLES: Record<AdminNav, string> = {
  overview: 'System Overview',
  users: 'User Management',
  orders: 'All Orders',
  audit: 'Audit Logs',
};

function sanitizeMetadata(metadata: Record<string, unknown>): string {
  const safe: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(metadata)) {
    if (!/password|secret|token|sid|hash/i.test(k)) {
      safe[k] = v;
    }
  }
  return JSON.stringify(safe);
}

export function AdminDashboard({ currentUser, onLogout }: AdminDashboardProps) {
  const [activeNav, setActiveNav] = useState<AdminNav>('overview');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Users state (full list from GET /api/admin/users)
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'' | UserRole>('');
  const [activeFilter, setActiveFilter] = useState<'' | 'true' | 'false'>('');
  const [userPage, setUserPage] = useState(1);
  const userPageLimit = 10;

  // Create wholesaler modal
  const [createWsOpen, setCreateWsOpen] = useState(false);
  const [wsName, setWsName] = useState('');
  const [wsEmail, setWsEmail] = useState('');
  const [wsPassword, setWsPassword] = useState('');
  const [creatingWs, setCreatingWs] = useState(false);

  // Account status confirmation
  const [statusTarget, setStatusTarget] = useState<User | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  // Orders state
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<{
    order: Order;
    statusHistory: OrderStatusHistoryEntry[];
  } | null>(null);

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);
  const [auditLoading, setAuditLoading] = useState(false);
  const [actionFilter, setActionFilter] = useState('');

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const data = await adminApi.listUsers();
      setAllUsers(data);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setUsersLoading(false);
    }
  }, []);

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

  const loadAuditLogs = useCallback(async (page = auditPage, limit = 20) => {
    setAuditLoading(true);
    try {
      const res = await adminApi.listAuditLogs({
        ...(actionFilter.trim() ? { action: actionFilter.trim() } : {}),
        page,
        limit,
      });
      setAuditLogs(res.items);
      setAuditTotal(res.total);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setAuditLoading(false);
    }
  }, [auditPage, actionFilter]);

  useEffect(() => {
    setError(null);
    if (activeNav === 'overview') {
      void loadUsers();
      void loadOrders(1);
      void loadAuditLogs(1, 10);
    } else if (activeNav === 'users') {
      void loadUsers();
    } else if (activeNav === 'orders') {
      void loadOrders(ordersPage);
    } else {
      void loadAuditLogs(auditPage, 20);
    }
  }, [activeNav, ordersPage, auditPage, loadUsers, loadOrders, loadAuditLogs]);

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
      setCreateWsOpen(false);
      setNotice(`Wholesaler account created for ${created.email}.`);
      await loadUsers();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setCreatingWs(false);
    }
  }

  async function confirmToggleUserStatus() {
    if (!statusTarget) return;
    setStatusBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await adminApi.updateUserStatus(statusTarget.id, !statusTarget.isActive);
      setNotice(`Account ${updated.email} is now ${updated.isActive ? 'active' : 'disabled'}.`);
      setStatusTarget(null);
      await loadUsers();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setStatusBusy(false);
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

  const filteredUsers = allUsers.filter((u) => {
    if (roleFilter && u.role !== roleFilter) return false;
    if (activeFilter && String(u.isActive) !== activeFilter) return false;
    if (userSearch.trim()) {
      const q = userSearch.trim().toLowerCase();
      if (!u.fullName.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const pagedUsers = filteredUsers.slice(
    (userPage - 1) * userPageLimit,
    userPage * userPageLimit,
  );

  const userColumns: TableColumn<User>[] = [
    { key: 'id', header: 'ID', render: (u) => `#${u.id}` },
    { key: 'name', header: 'Full Name', render: (u) => <strong>{u.fullName}</strong> },
    { key: 'email', header: 'Email', render: (u) => u.email },
    { key: 'role', header: 'Role', render: (u) => <StatusBadge label={u.role} variant="info" /> },
    {
      key: 'status',
      header: 'Status',
      render: (u) => (
        <StatusBadge
          label={u.isActive ? 'Active' : 'Disabled'}
          variant={u.isActive ? 'success' : 'danger'}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (u) => {
        const isSelf = u.id === currentUser.id;
        return (
          <button
            type="button"
            className={`btn btn-sm ${u.isActive ? 'btn-danger' : 'btn-primary'}`}
            disabled={isSelf && u.isActive}
            title={isSelf ? 'Administrators cannot deactivate their own account' : undefined}
            onClick={() => setStatusTarget(u)}
          >
            {u.isActive ? 'Disable' : 'Enable'}
          </button>
        );
      },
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
    {
      key: 'wholesaler',
      header: 'Wholesaler',
      render: (o) => o.wholesalerName ?? `#${o.wholesalerId}`,
    },
    { key: 'total', header: 'Total (NPR)', render: (o) => formatCurrency(o.totalAmount) },
    {
      key: 'status',
      header: 'Status',
      render: (o) => <StatusBadge label={o.status} variant={getOrderStatusVariant(o.status)} />,
    },
    {
      key: 'created',
      header: 'Created',
      render: (o) => new Date(o.createdAt).toLocaleString(),
    },
    {
      key: 'actions',
      header: 'Details',
      render: (o) => (
        <button type="button" className="btn btn-sm" onClick={() => void handleViewOrder(o.id)}>
          View
        </button>
      ),
    },
  ];

  const auditColumns: TableColumn<AuditLogRecord>[] = [
    { key: 'actor', header: 'Actor', render: (l) => (l.actorUserId ? `#${l.actorUserId}` : 'System') },
    { key: 'action', header: 'Action', render: (l) => <StatusBadge label={l.action} variant="neutral" /> },
    {
      key: 'entity',
      header: 'Entity',
      render: (l) => `${l.entityType}${l.entityId ? ` #${l.entityId}` : ''}`,
    },
    { key: 'timestamp', header: 'Timestamp', render: (l) => new Date(l.createdAt).toLocaleString() },
    {
      key: 'meta',
      header: 'Metadata',
      render: (l) => <code>{sanitizeMetadata(l.metadata)}</code>,
    },
  ];

  const activeWholesalersCount = allUsers.filter(
    (u) => u.role === 'WHOLESALER' && u.isActive,
  ).length;
  const customersCount = allUsers.filter((u) => u.role === 'CUSTOMER').length;

  return (
    <AppShell
      user={currentUser}
      navItems={NAV_ITEMS}
      activeNav={activeNav}
      onNavChange={(id) => setActiveNav(id as AdminNav)}
      pageTitle={PAGE_TITLES[activeNav]}
      breadcrumb={`Admin / ${PAGE_TITLES[activeNav]}`}
      onLogout={onLogout}
    >
      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {notice && <AlertBanner type="success" message={notice} onDismiss={() => setNotice(null)} />}

      {activeNav === 'overview' && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Total Users</div>
              <div className="kpi-value">{usersLoading ? '—' : allUsers.length}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Active Wholesalers</div>
              <div className="kpi-value">{usersLoading ? '—' : activeWholesalersCount}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Customers</div>
              <div className="kpi-value">{usersLoading ? '—' : customersCount}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Total Orders</div>
              <div className="kpi-value">{ordersLoading ? '—' : ordersTotal}</div>
            </div>
          </div>

          <section className="surface">
            <div className="surface-header">
              <h2>Recent Activity</h2>
              <button type="button" className="btn btn-sm" onClick={() => setActiveNav('audit')}>
                View All Logs
              </button>
            </div>
            <DataTable
              columns={auditColumns}
              rows={auditLogs}
              rowKey={(l) => l.id}
              loading={auditLoading}
              emptyMessage="No audit events recorded yet."
            />
          </section>
        </>
      )}

      {activeNav === 'users' && (
        <section className="surface">
          <div className="surface-header">
            <div className="btn-row">
              <input
                type="search"
                aria-label="Search users by name or email"
                placeholder="Search name or email..."
                value={userSearch}
                onChange={(e) => {
                  setUserSearch(e.target.value);
                  setUserPage(1);
                }}
              />
              <select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value as '' | UserRole);
                  setUserPage(1);
                }}
              >
                <option value="">All Roles</option>
                <option value="ADMIN">ADMIN</option>
                <option value="WHOLESALER">WHOLESALER</option>
                <option value="CUSTOMER">CUSTOMER</option>
              </select>
              <select
                aria-label="Filter by account status"
                value={activeFilter}
                onChange={(e) => {
                  setActiveFilter(e.target.value as '' | 'true' | 'false');
                  setUserPage(1);
                }}
              >
                <option value="">All Statuses</option>
                <option value="true">Active</option>
                <option value="false">Disabled</option>
              </select>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setCreateWsOpen(true)}
            >
              + Create Wholesaler
            </button>
          </div>

          <DataTable
            columns={userColumns}
            rows={pagedUsers}
            rowKey={(u) => u.id}
            loading={usersLoading}
            emptyMessage="No users match the selected filters."
          />

          <Pagination
            page={userPage}
            limit={userPageLimit}
            total={filteredUsers.length}
            onPageChange={setUserPage}
          />
        </section>
      )}

      {activeNav === 'orders' && (
        <section className="surface">
          <div className="surface-header">
            <h2>Platform Orders</h2>
            <button type="button" className="btn btn-sm" onClick={() => void loadOrders(ordersPage)}>
              Refresh
            </button>
          </div>
          <DataTable
            columns={orderColumns}
            rows={orders}
            rowKey={(o) => o.id}
            loading={ordersLoading}
            emptyMessage="No orders have been placed yet."
          />
          <Pagination
            page={ordersPage}
            limit={15}
            total={ordersTotal}
            onPageChange={setOrdersPage}
          />
        </section>
      )}

      {activeNav === 'audit' && (
        <section className="surface">
          <div className="surface-header">
            <h2>System Audit Logs</h2>
            <div className="btn-row">
              <input
                type="text"
                aria-label="Filter by action"
                placeholder="Filter action (e.g. ORDER_CREATED)"
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setAuditPage(1);
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void loadAuditLogs(auditPage, 20)}
              >
                Refresh
              </button>
            </div>
          </div>

          <DataTable
            columns={auditColumns}
            rows={auditLogs}
            rowKey={(l) => l.id}
            loading={auditLoading}
            emptyMessage="No audit logs found."
          />
          <Pagination
            page={auditPage}
            limit={20}
            total={auditTotal}
            onPageChange={setAuditPage}
          />
        </section>
      )}

      <Modal
        open={createWsOpen}
        title="Create Wholesaler Account"
        onClose={() => setCreateWsOpen(false)}
      >
        <form onSubmit={handleCreateWholesaler} className="form-stack">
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
          <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setCreateWsOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={creatingWs}>
              {creatingWs ? 'Creating...' : 'Create Wholesaler'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={statusTarget !== null}
        title={statusTarget?.isActive ? 'Disable User Account' : 'Enable User Account'}
        message={
          statusTarget?.isActive
            ? `Disable ${statusTarget.email}? All active sessions for this user will be immediately revoked.`
            : `Re-enable ${statusTarget?.email ?? ''}?`
        }
        confirmLabel={statusTarget?.isActive ? 'Disable Account' : 'Enable Account'}
        confirmVariant={statusTarget?.isActive ? 'danger' : 'primary'}
        busy={statusBusy}
        onConfirm={() => void confirmToggleUserStatus()}
        onCancel={() => setStatusTarget(null)}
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
