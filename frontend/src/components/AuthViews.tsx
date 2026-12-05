import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { authApi, formatApiError } from '../api/client.ts';
import type { User } from '../types/api.ts';
import { AuthShowcase } from './AuthShowcase.tsx';
import { Brand } from './ui/Brand.tsx';
import { PasswordField } from './ui/PasswordField.tsx';
import { AlertBanner } from './ui/AlertBanner.tsx';

interface AuthViewsProps {
  onAuthenticated: (user: User) => void;
  sessionNotice?: string | null;
}

export function AuthViews({ onAuthenticated, sessionNotice }: AuthViewsProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [confirmation, setConfirmation] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    document.title = (mode === 'login' ? 'Sign in' : 'Create an account') + ' · IOMS';
  }, [mode]);
  function switchMode(nextMode: 'login' | 'register') {
    setPassword('');
    setConfirmation('');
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

    if (mode === 'register' && confirmation !== password) {
      setError('Passwords must match');
      return;
    }
    if (loading) return;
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
      <AuthShowcase />
      <div className="auth-side">
        <div className="auth-brand">
          <Brand />
          <span>Inventory &amp; orders</span>
        </div>
        <div className="auth-card">
          <h1>{mode === 'login' ? 'Welcome back.' : "Let's get started."}</h1>
          <p className="auth-intro">
            {mode === 'login'
              ? 'Sign in to your workspace.'
              : 'Create your account and start shopping.'}
          </p>
          {sessionNotice && <AlertBanner type="info" message={sessionNotice} />}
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
                <label htmlFor="auth-full-name">Full name</label>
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

            <PasswordField
              label="Password"
              value={password}
              onChange={setPassword}
              create={mode === 'register'}
              strength={mode === 'register'}
            />
            {mode === 'register' && (
              <PasswordField
                label="Confirm password"
                value={confirmation}
                onChange={setConfirmation}
                create
              />
            )}
            <button type="submit" className="btn btn-primary auth-submit-btn" disabled={loading}>
              <span>
                {loading
                  ? mode === 'login'
                    ? 'Signing in...'
                    : 'Creating account...'
                  : mode === 'login'
                    ? 'Sign in'
                    : 'Create account'}
              </span>
              {!loading && <ArrowRight className="auth-submit-arrow" size={16} aria-hidden="true" />}
            </button>
          </form>
          <p className="switch-auth">
            {mode === 'login' ? 'New customer?' : 'Already registered?'}{' '}
            <button
              className="text-button"
              disabled={loading}
              onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
            >
              {mode === 'login' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
        </div>
      </div>
    </main>
  );
}
