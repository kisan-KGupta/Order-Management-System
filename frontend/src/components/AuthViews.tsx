import { useState, type FormEvent } from 'react';
import { authApi, formatApiError } from '../api/client.ts';
import type { User } from '../types/api.ts';
import { AlertBanner } from './ui/AlertBanner.tsx';

interface AuthViewsProps {
  onAuthenticated: (user: User) => void;
  sessionNotice?: string | null;
}

export function AuthViews({ onAuthenticated, sessionNotice }: AuthViewsProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  function switchMode(nextMode: 'login' | 'register') {
    setMode(nextMode);
    setError(null);
    setSuccessMessage(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (mode === 'register' && password.length < 12) {
      setError('Password must be at least 12 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const user = await authApi.login({ email: email.trim(), password });
        onAuthenticated(user);
      } else {
        await authApi.register({
          email: email.trim(),
          password,
          fullName: fullName.trim(),
        });
        setMode('login');
        setPassword('');
        setSuccessMessage('Account created. Sign in with your credentials.');
      }
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <h1>Inventory &amp; Order Management</h1>
        <p className="muted" style={{ marginTop: 0 }}>
          Sign in to access your workspace or register a customer account.
        </p>

        {sessionNotice && <AlertBanner type="error" message={sessionNotice} />}

        <div className="tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`tab-btn ${mode === 'login' ? 'active' : ''}`}
            onClick={() => switchMode('login')}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`tab-btn ${mode === 'register' ? 'active' : ''}`}
            onClick={() => switchMode('register')}
          >
            Customer Registration
          </button>
        </div>

        {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
        {successMessage && (
          <AlertBanner
            type="success"
            message={successMessage}
            onDismiss={() => setSuccessMessage(null)}
          />
        )}

        <form onSubmit={handleSubmit} className="form-stack">
          {mode === 'register' && (
            <div className="field">
              <label htmlFor="auth-full-name">Full Name</label>
              <input
                id="auth-full-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={mode === 'register' ? 12 : 1}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
            {mode === 'register' && (
              <span className="muted">Minimum 12 characters required.</span>
            )}
          </div>

          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading
              ? mode === 'login'
                ? 'Signing in...'
                : 'Creating account...'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Customer Account'}
          </button>
        </form>
      </div>
    </main>
  );
}
