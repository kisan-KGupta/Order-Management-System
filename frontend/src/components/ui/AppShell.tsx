import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  Compass,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Store,
  UserRound,
  Users,
  Warehouse,
} from 'lucide-react';
import type { User } from '../../types/api.ts';
import { Brand } from './Brand.tsx';
import { Modal } from './Modal.tsx';

export interface NavItem {
  id: string;
  label: string;
  badge?: string | number;
}

interface AppShellProps {
  user: User;
  navItems: NavItem[];
  activeNav: string;
  onNavChange: (id: string) => void;
  pageTitle: string;
  onLogout: () => void;
  children: ReactNode;
}

const SIDEBAR_STORAGE_KEY = 'ioms.sidebar.collapsed';

const NAV_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  products: Package,
  inventory: Warehouse,
  orders: ShoppingBag,
  customers: Users,
  users: Users,
  wholesalers: Store,
  movements: ArrowLeftRight,
  audit: History,
  browse: Compass,
  cart: ShoppingCart,
  account: UserRound,
};

export function AppShell({
  user,
  navItems,
  activeNav,
  onNavChange,
  pageTitle,
  onLogout,
  children,
}: AppShellProps) {
  const [menu, setMenu] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const role = { ADMIN: 'Administration', WHOLESALER: 'Wholesale', CUSTOMER: 'Store' }[user.role];
  const primaryItems = navItems.filter((item) => item.id !== 'account');
  const initials = user.fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('');

  useEffect(() => {
    document.title = pageTitle + ' · IOMS';
    window.scrollTo(0, 0);
  }, [pageTitle]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors in restricted environments
      }
      return next;
    });
  }

  function go(id: string) {
    setMenu(false);
    onNavChange(id);
  }

  function navLink(item: NavItem, showIcon = true) {
    const Icon = NAV_ICONS[item.id] ?? LayoutDashboard;
    return (
      <a
        key={item.id}
        href={'#' + item.id}
        title={collapsed ? item.label : undefined}
        aria-current={activeNav === item.id ? 'page' : undefined}
        onClick={(event) => {
          event.preventDefault();
          go(item.id);
        }}
      >
        {showIcon && <Icon className="sidebar-icon" aria-hidden="true" />}
        <span className="sidebar-label">{item.label}</span>
        {item.badge ? <span className="nav-count">{item.badge}</span> : null}
      </a>
    );
  }

  return (
    <div className={'app-shell' + (collapsed ? ' sidebar-collapsed' : '')}>
      <a
        className="skip"
        href="#workspace"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('workspace')?.focus();
        }}
      >
        Skip to content
      </a>

      <aside className="sidebar" aria-label="Primary navigation">
        <div className="sidebar-head">
          <a
            href="#overview"
            className="sidebar-brand"
            aria-label="IOMS home"
            onClick={(e) => {
              e.preventDefault();
              go(primaryItems[0]?.id ?? 'overview');
            }}
          >
            <Brand />
          </a>
          <button
            type="button"
            className="icon-button sidebar-toggle"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            onClick={toggleCollapsed}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Workspace">
          <span className="sidebar-group">{user.role === 'CUSTOMER' ? 'Store' : 'Workspace'}</span>
          {primaryItems.map((item) => navLink(item, true))}
        </nav>

        <div className="sidebar-foot">
          <a
            href="#account"
            title={collapsed ? 'Account settings' : undefined}
            aria-current={activeNav === 'account' ? 'page' : undefined}
            onClick={(event) => {
              event.preventDefault();
              go('account');
            }}
          >
            <Settings className="sidebar-icon" aria-hidden="true" />
            <span className="sidebar-label">Account settings</span>
          </a>

          <button
            type="button"
            className="sidebar-profile"
            title={collapsed ? `${user.fullName} (${role})` : undefined}
            onClick={() => go('account')}
          >
            <span className="initials" aria-hidden="true">
              {initials}
            </span>
            <span className="sidebar-profile-meta">
              <strong>{user.fullName}</strong>
              <small>{role}</small>
            </span>
          </button>

          <button
            type="button"
            className="sidebar-logout"
            title={collapsed ? 'Sign out' : undefined}
            onClick={onLogout}
          >
            <LogOut className="sidebar-icon" aria-hidden="true" />
            <span className="sidebar-label">Sign out</span>
          </button>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <button
            type="button"
            className="icon-button mobile-menu"
            aria-label="Open navigation"
            onClick={() => setMenu(true)}
          >
            <Menu />
          </button>
          <span className="workspace-name">
            <span>IOMS</span> <span className="separator">/</span> <span>{role}</span>
          </span>
          <button
            type="button"
            className="identity"
            title={`${user.fullName} — Account settings`}
            onClick={() => go('account')}
          >
            <span className="initials" aria-hidden="true">
              {initials}
            </span>
            <span>{user.fullName}</span>
          </button>
        </header>
        <main id="workspace" tabIndex={-1} className="page" key={activeNav}>
          <header className="page-heading">
            <h1>{pageTitle}</h1>
          </header>
          {children}
        </main>
      </div>

      <Modal open={menu} title="Navigation" onClose={() => setMenu(false)} maxWidth={360}>
        <nav className="menu-list" aria-label="Mobile navigation">
          {primaryItems.map((item) => navLink(item, true))}
          {navLink({ id: 'account', label: 'Account settings' }, true)}
          <button type="button" onClick={onLogout}>
            <LogOut className="sidebar-icon" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </nav>
      </Modal>
    </div>
  );
}
