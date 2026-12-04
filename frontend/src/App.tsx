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
      <main className="auth-page">
        <div className="auth-card">
          <p className="muted" style={{ margin: 0 }}>
            Checking active session...
          </p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <AuthViews
        sessionNotice={sessionNotice}
        onAuthenticated={(loggedInUser) => {
          setSessionNotice(null);
          setUser(loggedInUser);
        }}
      />
    );
  }

  if (user.role === 'ADMIN') {
    return <AdminDashboard currentUser={user} onLogout={() => void handleLogout()} />;
  }

  if (user.role === 'WHOLESALER') {
    return <WholesalerDashboard currentUser={user} onLogout={() => void handleLogout()} />;
  }

  return <CustomerDashboard currentUser={user} onLogout={() => void handleLogout()} />;
}
