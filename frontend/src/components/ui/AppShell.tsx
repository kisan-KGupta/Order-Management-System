import { useState, type ReactNode } from 'react';
import type { User } from '../../types/api.ts';
import { StatusBadge } from './StatusBadge.tsx';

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
  breadcrumb: string;
  onLogout: () => void;
  children: ReactNode;
}

export function AppShell({
  user,
  navItems,
  activeNav,
  onNavChange,
  pageTitle,
  breadcrumb,
  onLogout,
  children,
}: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="layout-root">
      {sidebarOpen && (
        <div
          className="sidebar-overlay"
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`sidebar ${sidebarOpen ? 'open' : ''}`}
        aria-label="Primary navigation"
      >
        <div className="sidebar-brand">
          <div className="brand-title">IOMS</div>
          <div className="brand-subtitle">Inventory &amp; Orders</div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const isActive = item.id === activeNav;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-link ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  onNavChange(item.id);
                  setSidebarOpen(false);
                }}
              >
                <span>{item.label}</span>
                {item.badge !== undefined && <span className="nav-badge">{item.badge}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-name">{user.fullName}</div>
          <div className="sidebar-user-email">{user.email}</div>
        </div>
      </aside>

      <div className="layout-main">
        <header className="app-header">
          <div className="header-left">
            <button
              type="button"
              className="btn btn-sm mobile-menu-btn"
              aria-label="Toggle navigation menu"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((open) => !open)}
            >
              Menu
            </button>
            <div>
              <div className="breadcrumb">{breadcrumb}</div>
              <h1 className="page-title">{pageTitle}</h1>
            </div>
          </div>

          <div className="header-right">
            <div className="user-chip">
              <span className="user-chip-name">{user.fullName}</span>
              <StatusBadge label={user.role} variant="info" />
            </div>
            <button type="button" className="btn btn-sm" onClick={onLogout}>
              Sign Out
            </button>
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>
    </div>
  );
}
