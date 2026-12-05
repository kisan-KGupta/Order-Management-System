/**
 * Adapted from the Depot animated order button by Code and Chill
 * for React, TypeScript, and Vite using the Modern Graphite design system
 * and real asynchronous API confirmation.
 */
import { useEffect, useRef, useState } from 'react';
import { PackageCheck } from 'lucide-react';

export type DepotButtonStatus =
  | 'idle'
  | 'submitting'
  | 'animating'
  | 'awaiting'
  | 'success'
  | 'error';

interface DepotOrderButtonProps {
  disabled?: boolean;
  label?: string;
  onOrder: () => Promise<boolean>;
  onSuccessComplete?: () => void;
}

export function DepotOrderButton({
  disabled = false,
  label = 'Place Order',
  onOrder,
  onSuccessComplete,
}: DepotOrderButtonProps) {
  const [status, setStatus] = useState<DepotButtonStatus>('idle');
  const timersRef = useRef<number[]>([]);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
      timersRef.current = [];
    };
  }, []);

  function clearTimers() {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }

  async function handleClick() {
    if (disabled || (status !== 'idle' && status !== 'error')) {
      return;
    }

    clearTimers();
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    setStatus(reducedMotion ? 'awaiting' : 'animating');

    let animDone = reducedMotion;
    let apiOutcome: 'pending' | 'ok' | 'fail' = 'pending';

    const finishIfReady = () => {
      if (!mountedRef.current) return;
      if (apiOutcome === 'fail') {
        clearTimers();
        setStatus('error');
        const resetId = window.setTimeout(() => {
          if (mountedRef.current) setStatus('idle');
        }, 1200);
        timersRef.current.push(resetId);
        return;
      }
      if (apiOutcome === 'ok' && animDone) {
        setStatus('success');
        const doneId = window.setTimeout(() => {
          if (mountedRef.current) {
            onSuccessComplete?.();
            setStatus('idle');
          }
        }, 1100);
        timersRef.current.push(doneId);
        return;
      }
      if (animDone && apiOutcome === 'pending') {
        setStatus('awaiting');
      }
    };

    if (!reducedMotion) {
      const animTimer = window.setTimeout(() => {
        animDone = true;
        finishIfReady();
      }, 3400);
      timersRef.current.push(animTimer);
    }

    try {
      const ok = await onOrder();
      apiOutcome = ok ? 'ok' : 'fail';
    } catch {
      apiOutcome = 'fail';
    }
    finishIfReady();
  }

  const isBusy = status === 'submitting' || status === 'animating' || status === 'awaiting';
  const liveMessage =
    status === 'animating' || status === 'awaiting' || status === 'submitting'
      ? 'Submitting order to server…'
      : status === 'success'
        ? 'Order placed.'
        : status === 'error'
          ? 'Order could not be placed. Please review the error message.'
          : '';

  return (
    <div className="depot-btn-wrap">
      <button
        type="button"
        className={`depot-order-btn status-${status}`}
        disabled={disabled || isBusy || status === 'success'}
        aria-busy={isBusy}
        onClick={() => void handleClick()}
      >
        <span className="depot-idle-content">
          <PackageCheck className="depot-pkg-icon" size={16} aria-hidden="true" />
          <span>{label}</span>
        </span>

        <span className="depot-stage" aria-hidden="true">
          <span className="depot-parcel" />
          <svg className="depot-van" viewBox="0 0 112 42" fill="none">
            <rect
              x="2"
              y="6"
              width="70"
              height="26"
              rx="4"
              fill="#F5F5F5"
              stroke="#E5E5E8"
              strokeWidth="1.5"
            />
            <rect className="depot-shutter" x="4" y="10" width="14" height="18" rx="2" fill="#E5E5E8" />
            <text
              x="44"
              y="22"
              textAnchor="middle"
              fill="#18181B"
              fontSize="8.5"
              fontWeight="600"
              letterSpacing="0.08em"
              fontFamily="Geist, system-ui, sans-serif"
            >
              IOMS
            </text>
            <path
              d="M72 12h18l10 9v11H72V12Z"
              fill="#EEEEF0"
              stroke="#D4D4D8"
              strokeWidth="1.5"
            />
            <path d="M77 15h11l6 6H77v-6Z" fill="#FFFFFF" />
            <circle className="depot-wheel" cx="22" cy="34" r="5.5" fill="#18181B" />
            <circle cx="22" cy="34" r="2" fill="#B9BAC2" />
            <circle className="depot-wheel" cx="86" cy="34" r="5.5" fill="#18181B" />
            <circle cx="86" cy="34" r="2" fill="#B9BAC2" />
          </svg>
        </span>

        <span className="depot-awaiting-content" aria-hidden={status !== 'awaiting'}>
          <span className="depot-spinner" />
          <span>Confirming order…</span>
        </span>

        <span className="depot-success-content" aria-hidden={status !== 'success'}>
          <svg className="depot-check" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path
              d="M4.5 10.5 8.2 14.2 15.5 6.8"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Order placed</span>
        </span>
      </button>
      <span className="sr-only-live" role="status" aria-live="polite">
        {liveMessage}
      </span>
    </div>
  );
}
