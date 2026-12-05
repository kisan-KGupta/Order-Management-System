import { useEffect, useState } from 'react';
import { authApi, formatApiError, type AccountSummary } from '../api/client.ts';
export function useAccountSummary() {
  const [data, setData] = useState<AccountSummary | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    authApi
      .summary()
      .then((value) => {
        if (active) setData(value);
      })
      .catch((err) => {
        if (active) setError(formatApiError(err));
      });
    return () => {
      active = false;
    };
  }, []);
  return { data, error };
}
