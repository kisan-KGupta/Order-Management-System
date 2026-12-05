import { lazy, Suspense, useEffect, useState } from 'react';
import { authApi, setOnUnauthorized } from './api/client.ts';
import { AccountContext } from './components/AccountContext.ts';
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard.tsx').then((module) => ({ default: module.AdminDashboard })),
);
import { AuthViews } from './components/AuthViews.tsx';
import { IntroSplash } from './components/IntroSplash.tsx';
const CustomerDashboard = lazy(() =>
  import('./components/CustomerDashboard.tsx').then((module) => ({
    default: module.CustomerDashboard,
  })),
);
const WholesalerDashboard = lazy(() =>
  import('./components/WholesalerDashboard.tsx').then((module) => ({
    default: module.WholesalerDashboard,
  })),
);
import type { User } from './types/api.ts';

const INTRO_STORAGE_KEY = 'ioms.intro.seen';

function shouldShowIntro(): boolean {
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }
    return window.sessionStorage.getItem(INTRO_STORAGE_KEY) !== '1';
  } catch {
    return false;
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [introDone, setIntroDone] = useState<boolean>(() => !shouldShowIntro());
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
        setSessionNotice('The server could not be reached. Try signing in again.');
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
    } catch {
      setSessionNotice('Sign out failed. Please try again.');
      return;
    }
    window.history.replaceState(null, '', window.location.pathname);
    setUser(null);
    setSessionNotice(null);
  }

  if (!introDone) {
    return (
      <IntroSplash
        ready={!checkingSession}
        onComplete={() => {
          try {
            window.sessionStorage.setItem(INTRO_STORAGE_KEY, '1');
          } catch {
            // Ignore storage errors
          }
          setIntroDone(true);
        }}
      />
    );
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

  const Dashboard =
    user.role === 'ADMIN'
      ? AdminDashboard
      : user.role === 'WHOLESALER'
        ? WholesalerDashboard
        : CustomerDashboard;
  return (
    <AccountContext.Provider
      value={{
        updated: setUser,
        passwordChanged: () => {
          window.history.replaceState(null, '', window.location.pathname);
          setUser(null);
          setSessionNotice('Password changed. Sign in again.');
        },
      }}
    >
      {sessionNotice && <p role="alert">{sessionNotice}</p>}
      <Suspense
        fallback={
          <p className="state-box" role="status">
            Loading workspace…
          </p>
        }
      >
        <Dashboard currentUser={user} onLogout={() => void handleLogout()} />
      </Suspense>
    </AccountContext.Provider>
  );
}
