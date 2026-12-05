import { useEffect, useState } from 'react';

export function usePage<T extends string>(allowed: readonly T[], fallback: T) {
  function current() {
    const value = window.location.hash.slice(1) as T;
    return allowed.includes(value) ? value : fallback;
  }
  const [page, setPage] = useState<T>(current);
  useEffect(() => {
    const sync = () => {
      const value = window.location.hash.slice(1) as T;
      setPage(allowed.includes(value) ? value : fallback);
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [allowed, fallback]);
  function navigate(value: T) {
    window.location.hash = value;
    setPage(value);
  }
  return [page, navigate] as const;
}
