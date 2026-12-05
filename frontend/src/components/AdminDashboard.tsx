import { PasswordField } from './ui/PasswordField.tsx';
import { OrderFilters, type OrderQuery } from './OrderFilters.tsx';
import { ActivityChart } from './ActivityChart.tsx';
import { usePage } from './ui/usePage.ts';
import { AccountPage } from './AccountPage.tsx';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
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
import { getOrderStatusVariant } from '../utils/orderStatus.ts';
import { StatusBadge } from './ui/StatusBadge.tsx';

type AdminNav = 'overview' | 'users' | 'orders' | 'audit' | 'wholesalers' | 'account';

interface AdminDashboardProps {
  currentUser: User;
  onLogout: () => void;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'users', label: 'Users' },
  { id: 'wholesalers', label: 'Wholesalers' },
  { id: 'orders', label: 'Orders' },
  { id: 'audit', label: 'Activity' },
];

const PAGE_TITLES: Record<AdminNav, string> = {
  account: 'Account settings',
  overview: 'Overview',
  users: 'Users',
  wholesalers: 'Wholesalers',
  orders: 'Orders',
  audit: 'Activity',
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

const PAGES = Object.keys(PAGE_TITLES) as AdminNav[];

export function AdminDashboard({ currentUser, onLogout }: AdminDashboardProps) {
  const [activeNav, setActiveNav] = usePage(PAGES, 'overview');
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
  const [wsConfirm, setWsConfirm] = useState('');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [sortUsers, setSortUsers] = useState('recent');
  const [wsPassword, setWsPassword] = useState('');
  const [creatingWs, setCreatingWs] = useState(false);

  // Account status confirmation
  const [statusTarget, setStatusTarget] = useState<User | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  // Orders state
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderQuery, setOrderQuery] = useState<OrderQuery>({});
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

  const usersSeq = useRef(0);
  const ordersSeq = useRef(0);
  const auditSeq = useRef(0);

  const loadUsers = useCallback(async () => {
    const seq = ++usersSeq.current;
    setUsersLoading(true);
    try {
      const data = await adminApi.listUsers();
      if (seq !== usersSeq.current) return;
      setAllUsers(data);
    } catch (err) {
      if (seq === usersSeq.current) setError(formatApiError(err));
    } finally {
      if (seq === usersSeq.current) setUsersLoading(false);
    }
  }, []);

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

  const loadAuditLogs = useCallback(
    async (page = auditPage, limit = 20) => {
      const seq = ++auditSeq.current;
      setAuditLoading(true);
      try {
        const res = await adminApi.listAuditLogs({
          ...(actionFilter.trim() ? { action: actionFilter.trim() } : {}),
          page,
          limit,
        });
        if (seq !== auditSeq.current) return;
        setAuditLogs(res.items);
        setAuditTotal(res.total);
      } catch (err) {
        if (seq === auditSeq.current) setError(formatApiError(err));
      } finally {
        if (seq === auditSeq.current) setAuditLoading(false);
      }
    },
    [auditPage, actionFilter],
  );

  useEffect(() => {
    setError(null);
    if (activeNav === 'overview') {
      void loadUsers();
      void loadOrders(1);
      void loadAuditLogs(1, 10);
    } else if (activeNav === 'users' || activeNav === 'wholesalers') {
      void loadUsers();
    } else if (activeNav === 'orders') {
      void loadOrders(ordersPage);
    } else if (activeNav === 'audit') {
      void loadAuditLogs(auditPage, 20);
    }
  }, [activeNav, ordersPage, auditPage, loadUsers, loadOrders, loadAuditLogs]);

  async function handleCreateWholesaler(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (wsConfirm !== wsPassword) {
      setError('Passwords must match');
      return;
    }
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
      setWsConfirm('');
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
    if (activeNav === 'wholesalers' && u.role !== 'WHOLESALER') return false;
    if (activeNav !== 'wholesalers' && roleFilter && u.role !== roleFilter) return false;
    if (activeFilter && String(u.isActive) !== activeFilter) return false;
    if (userSearch.trim()) {
      const q = userSearch.trim().toLowerCase();
      if (!u.fullName.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  filteredUsers.sort((a, b) =>
    sortUsers === 'name'
      ? a.fullName.localeCompare(b.fullName)
      : (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
  );
  const pagedUsers = filteredUsers.slice((userPage - 1) * userPageLimit, userPage * userPageLimit);

  const userColumns: TableColumn<User>[] = [
    {
      key: 'name',
      header: 'Full name',
      render: (u) => (
        <span className="item-name">
          <span className="initials">
            {u.fullName
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0])
              .join('')}
          </span>
          <button className="plain row-link" onClick={() => setSelectedUser(u)}>
            {u.fullName}
          </button>
        </span>
      ),
    },
    { key: 'email', header: 'Email', render: (u) => u.email },
    {
      key: 'joined',
      header: 'Joined',
      render: (u) => (u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'),
    },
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
    { key: 'id', header: 'Order', render: (o) => `#${o.id}` },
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
    {
      key: 'actor',
      header: 'Actor',
      render: (l) => (l.actorUserId ? `#${l.actorUserId}` : 'System'),
    },
    {
      key: 'action',
      header: 'Action',
      render: (l) => <StatusBadge label={l.action} variant="neutral" />,
    },
    {
      key: 'entity',
      header: 'Entity',
      render: (l) => `${l.entityType}${l.entityId ? ` #${l.entityId}` : ''}`,
    },
    {
      key: 'timestamp',
      header: 'Timestamp',
      render: (l) => new Date(l.createdAt).toLocaleString(),
    },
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
      onNavChange={(id) => {
        setUserPage(1);
        setActiveNav(id as AdminNav);
      }}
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
                Welcome back, {currentUser.fullName}. Oversee platform accounts, wholesaler status,
                and system audit activity.
              </p>
            </div>
            <div className="btn-row">
              <button type="button" className="btn btn-sm" onClick={() => setActiveNav('audit')}>
                Audit logs
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setCreateWsOpen(true)}
              >
                + Create wholesaler
              </button>
            </div>
          </div>

          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Users</div>
              <div className="kpi-value">{usersLoading ? '—' : allUsers.length}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Active wholesalers</div>
              <div className="kpi-value">{usersLoading ? '—' : activeWholesalersCount}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Customers</div>
              <div className="kpi-value">{usersLoading ? '—' : customersCount}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Orders</div>
              <div className="kpi-value">{ordersLoading ? '—' : ordersTotal}</div>
            </div>
          </div>

          <div className="overview-spread">
            <ActivityChart />
            <section className="summary-list">
              <h2>Account distribution</h2>
              {(['ADMIN', 'WHOLESALER', 'CUSTOMER'] as const).map((role) => (
                <div key={role}>
                  <span>{role[0] + role.slice(1).toLowerCase()}</span>
                  <strong>
                    {usersLoading ? '—' : allUsers.filter((u) => u.role === role).length}
                  </strong>
                </div>
              ))}
              <button className="text-button" onClick={() => setCreateWsOpen(true)}>
                Create wholesaler
              </button>
            </section>
          </div>
          <section className="surface">
            <div className="surface-header">
              <h2>Recent activity</h2>
              <button type="button" className="btn btn-sm" onClick={() => setActiveNav('audit')}>
                View activity
              </button>
            </div>
            <DataTable
              columns={auditColumns.filter((col) => col.key !== 'meta')}
              rows={auditLogs.slice(0, 5)}
              rowKey={(l) => l.id}
              loading={auditLoading}
              emptyMessage="No audit events recorded yet."
            />
          </section>
          <div className="ledger-pair">
            <section>
              <div className="section-title">
                <h2>Recent registrations</h2>
                <button className="text-button" onClick={() => setActiveNav('users')}>
                  View users
                </button>
              </div>
              {allUsers
                .slice()
                .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
                .slice(0, 4)
                .map((u) => (
                  <div className="ledger-line" key={u.id}>
                    <button className="plain row-link" onClick={() => setSelectedUser(u)}>
                      {u.fullName}
                    </button>
                    <small>{u.role.toLowerCase()}</small>
                  </div>
                ))}
            </section>
            <section>
              <div className="section-title">
                <h2>Recent orders</h2>
                <button className="text-button" onClick={() => setActiveNav('orders')}>
                  View orders
                </button>
              </div>
              {orders.slice(0, 4).map((o) => (
                <div className="ledger-line" key={o.id}>
                  <button className="plain row-link" onClick={() => void handleViewOrder(o.id)}>
                    Order #{o.id}
                  </button>
                  <span>{formatCurrency(o.totalAmount)}</span>
                </div>
              ))}
              {!orders.length && <small>No orders yet</small>}
            </section>
          </div>
        </>
      )}

      {(activeNav === 'users' || activeNav === 'wholesalers') && (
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
              {activeNav !== 'wholesalers' && (
                <select
                  aria-label="Filter by role"
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value as '' | UserRole);
                    setUserPage(1);
                  }}
                >
                  <option value="">All roles</option>
                  <option value="ADMIN">Admin</option>
                  <option value="WHOLESALER">Wholesaler</option>
                  <option value="CUSTOMER">Customer</option>
                </select>
              )}
              <select
                aria-label="Filter by account status"
                value={activeFilter}
                onChange={(e) => {
                  setActiveFilter(e.target.value as '' | 'true' | 'false');
                  setUserPage(1);
                }}
              >
                <option value="">All statuses</option>
                <option value="true">Active</option>
                <option value="false">Disabled</option>
              </select>
              <select
                aria-label="Sort users"
                value={sortUsers}
                onChange={(e) => {
                  setSortUsers(e.target.value);
                  setUserPage(1);
                }}
              >
                <option value="recent">Newest first</option>
                <option value="name">Name A–Z</option>
              </select>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => setCreateWsOpen(true)}>
              + Create wholesaler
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
            <span className="muted">
              {auditTotal} {auditTotal === 1 ? 'event' : 'events'}
            </span>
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
          <Pagination page={auditPage} limit={20} total={auditTotal} onPageChange={setAuditPage} />
        </section>
      )}

      <Modal
        open={!!selectedUser}
        title={selectedUser?.fullName ?? 'User details'}
        onClose={() => setSelectedUser(null)}
      >
        {selectedUser && (
          <dl className="record-details">
            <dt>Email</dt>
            <dd>{selectedUser.email}</dd>
            <dt>Role</dt>
            <dd>{selectedUser.role.toLowerCase()}</dd>
            <dt>Account</dt>
            <dd>{selectedUser.isActive ? 'Active' : 'Disabled'}</dd>
            <dt>Joined</dt>
            <dd>
              {selectedUser.createdAt ? new Date(selectedUser.createdAt).toLocaleDateString() : '—'}
            </dd>
          </dl>
        )}
      </Modal>
      <Modal
        open={createWsOpen}
        title="Create wholesaler"
        onClose={() => {
          setCreateWsOpen(false);
          setWsPassword('');
          setWsConfirm('');
        }}
      >
        {error && <AlertBanner type="error" message={error} />}
        <form onSubmit={handleCreateWholesaler} className="form-stack">
          <div className="field">
            <label htmlFor="ws-name">Full name</label>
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
          <PasswordField
            label="Initial password"
            value={wsPassword}
            onChange={setWsPassword}
            create
            strength
          />
          <PasswordField
            label="Confirm password"
            value={wsConfirm}
            onChange={setWsConfirm}
            create
          />
          <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setCreateWsOpen(false);
                setWsPassword('');
                setWsConfirm('');
              }}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={creatingWs}>
              {creatingWs ? 'Creating...' : 'Create wholesaler'}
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
