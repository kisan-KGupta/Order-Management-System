import { useEffect, useState } from 'react';
import { authApi, setOnUnauthorized } from './api/client.ts';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AuthViews } from './components/AuthViews.tsx';
import { CustomerDashboard } from './components/CustomerDashboard.tsx';
import { WholesalerDashboard } from './components/WholesalerDashboard.tsx';
import type { User } from './types/api.ts';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  useEffect(() => {
    setOnUnauthorized(() => {
      setUser(null);
      setSessionNotice('Your session expired or is no longer valid. Please sign in again.');
    });

    authApi
      .me()
      .then((currentUser) => {
        setUser(currentUser);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setCheckingSession(false);
      });

    return () => {
      setOnUnauthorized(null);
    };
  }, []);

  async function handleLogout() {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
      setSessionNotice(null);
    }
  }

  if (checkingSession) {
    return (
      <main className="app-shell">
        <div className="card">
          <p className="muted">Checking active session...</p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <div className="app-shell">
        {sessionNotice && (
          <div className="alert alert-error" role="alert" style={{ maxWidth: 440, margin: '1rem auto' }}>
            {sessionNotice}
          </div>
        )}
        <AuthViews
          onAuthenticated={(loggedInUser) => {
            setSessionNotice(null);
            setUser(loggedInUser);
          }}
        />
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <h1>Inventory &amp; Order Management</h1>
        <div className="topbar-meta">
          <span>
            {user.fullName} ({user.email})
          </span>
          <span className="badge">{user.role}</span>
          <button type="button" className="btn btn-sm" onClick={() => void handleLogout()}>
            Sign Out
          </button>
        </div>
      </header>

      <main>
        {user.role === 'ADMIN' && <AdminDashboard currentUser={user} />}
        {user.role === 'WHOLESALER' && <WholesalerDashboard currentUser={user} />}
        {user.role === 'CUSTOMER' && <CustomerDashboard />}
      </main>
    </div>
  );
}
