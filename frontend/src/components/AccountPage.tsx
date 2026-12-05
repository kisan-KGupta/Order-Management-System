import { useContext, useState, type FormEvent } from 'react';
import { authApi, formatApiError } from '../api/client.ts';
import type { User } from '../types/api.ts';
import { AccountContext } from './AccountContext.ts';
import { PasswordField } from './ui/PasswordField.tsx';
import { AlertBanner } from './ui/AlertBanner.tsx';
import { formatCurrency } from '../utils/currency.ts';
import { useAccountSummary } from './useAccountSummary.ts';
export function AccountPage({ user, onLogout }: { user: User; onLogout: () => void }) {
  const account = useContext(AccountContext);
  const [name, setName] = useState(user.fullName);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { data, error: summaryError } = useAccountSummary();
  async function submit(e: FormEvent, security: boolean) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (security) {
        if (next !== confirm) throw new Error('Passwords must match');
        await authApi.changePassword(current, next, confirm);
        account.passwordChanged();
      } else {
        account.updated(await authApi.updateProfile(name.trim()));
        setNotice('Profile saved');
      }
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="account-layout">
      <aside className="account-record">
        <span className="initials large">
          {user.fullName
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0])
            .join('')}
        </span>
        <h2>{user.fullName}</h2>
        <p>{user.email}</p>
        <dl aria-busy={!data && !summaryError}>
          <dt>Role</dt>
          <dd>{user.role.toLowerCase()}</dd>
          <dt>Status</dt>
          <dd>{user.isActive ? 'Active' : 'Disabled'}</dd>
          {user.createdAt && (
            <>
              <dt>Joined</dt>
              <dd>{new Date(user.createdAt).toLocaleDateString()}</dd>
            </>
          )}
          {data && (
            <>
              <dt>Orders</dt>
              <dd>{data.orders.count}</dd>
              {user.role !== 'ADMIN' && (
                <>
                  <dt>Delivered value</dt>
                  <dd>{formatCurrency(data.orders.value)}</dd>
                </>
              )}
              {data.stock && (
                <>
                  <dt>Active products</dt>
                  <dd>{data.stock.products}</dd>
                  <dt>Units in stock</dt>
                  <dd>{data.stock.units}</dd>
                </>
              )}
            </>
          )}
        </dl>
        {summaryError && <p role="alert">{summaryError}</p>}
        {data?.recent.length ? (
          <>
            <h3>Your recent activity</h3>
            <ul>
              {data.recent.map((event, i) => (
                <li key={i}>
                  {event.action.replaceAll('_', ' ').toLowerCase()} ·{' '}
                  {new Date(event.date).toLocaleDateString()}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {user.role === 'CUSTOMER' && (
          <p>
            <a className="row-link" href="#orders">
              View order history
            </a>
          </p>
        )}
        <button className="btn" onClick={onLogout}>
          Sign out
        </button>
      </aside>
      <div className="account-forms">
        {error && <AlertBanner type="error" message={error} />}
        {notice && <AlertBanner type="success" message={notice} />}
        <form onSubmit={(e) => void submit(e, false)} className="form-stack">
          <h2>{user.role === 'WHOLESALER' ? 'Business details' : 'Personal details'}</h2>
          <label className="field">
            {user.role === 'WHOLESALER' ? 'Business name' : 'Full name'}
            <input
              value={name}
              required
              minLength={2}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
            />
          </label>
          <button className="btn btn-primary" disabled={busy || name.trim() === user.fullName}>
            Save changes
          </button>
        </form>
        <form onSubmit={(e) => void submit(e, true)} className="form-stack">
          <h2>Account security</h2>
          <p className="muted">Changing your password signs you out on all devices.</p>
          <PasswordField label="Current password" value={current} onChange={setCurrent} />
          <PasswordField label="New password" value={next} onChange={setNext} create strength />
          <PasswordField
            label="Confirm new password"
            value={confirm}
            onChange={setConfirm}
            create
          />
          <button className="btn" disabled={busy}>
            Change password
          </button>
        </form>
      </div>
    </div>
  );
}
