import { useState } from 'react';
import type { OrderStatus } from '../types/api.ts';
export interface OrderQuery {
  orderId?: string;
  status?: OrderStatus;
}
export function OrderFilters({
  value,
  onChange,
}: {
  value: OrderQuery;
  onChange: (q: OrderQuery) => void;
}) {
  const [id, setId] = useState(value.orderId ?? '');
  return (
    <form
      className="filters"
      onSubmit={(e) => {
        e.preventDefault();
        onChange({ ...value, orderId: id || undefined });
      }}
    >
      <input
        type="search"
        inputMode="numeric"
        pattern="[1-9][0-9]*"
        aria-label="Order number"
        placeholder="Order number"
        value={id}
        onChange={(e) => {
          setId(e.target.value);
          if (!e.target.value) onChange({ ...value, orderId: undefined });
        }}
      />
      <select
        aria-label="Order status"
        value={value.status ?? ''}
        onChange={(e) =>
          onChange({ ...value, status: (e.target.value as OrderStatus) || undefined })
        }
      >
        <option value="">All statuses</option>
        {['Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'].map((s) => (
          <option key={s} value={s.toUpperCase()}>
            {s}
          </option>
        ))}
      </select>
      <button className="btn">Search</button>
    </form>
  );
}
