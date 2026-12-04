import type { Order, OrderStatusHistoryEntry } from '../types/api.ts';
import { formatCurrency } from '../utils/currency.ts';
import { Modal } from './ui/Modal.tsx';
import { getOrderStatusVariant, StatusBadge } from './ui/StatusBadge.tsx';

interface OrderDetailPanelProps {
  order: Order;
  statusHistory: OrderStatusHistoryEntry[];
  onClose: () => void;
}

const PROGRESS_STEPS = ['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED'] as const;

export function OrderDetailPanel({ order, statusHistory, onClose }: OrderDetailPanelProps) {
  const currentStepIdx = PROGRESS_STEPS.indexOf(order.status as (typeof PROGRESS_STEPS)[number]);

  return (
    <Modal open title={`Order #${order.id} Details`} onClose={onClose} maxWidth={680}>
      <div className="btn-row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
        <StatusBadge label={order.status} variant={getOrderStatusVariant(order.status)} />
        <span className="muted">
          Total: <strong>{formatCurrency(order.totalAmount)}</strong> | Placed:{' '}
          {new Date(order.createdAt).toLocaleString()}
        </span>
      </div>

      <p className="muted" style={{ marginTop: 0 }}>
        Wholesaler: <strong>{order.wholesalerName ?? `#${order.wholesalerId}`}</strong>
        {order.customer
          ? ` | Customer: ${order.customer.fullName} (${order.customer.email})`
          : ''}
      </p>

      <div className="stepper" aria-label="Order progress">
        {order.status === 'CANCELLED' ? (
          <span className="step-item cancelled">CANCELLED</span>
        ) : (
          PROGRESS_STEPS.map((step, idx) => (
            <span
              key={step}
              className={`step-item ${currentStepIdx >= idx ? 'done' : ''}`}
            >
              {idx + 1}. {step}
            </span>
          ))
        )}
      </div>

      <h3 style={{ fontSize: '0.95rem', marginBottom: '0.5rem' }}>Line Items</h3>
      {order.items && order.items.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Product ID</th>
                <th>Quantity</th>
                <th>Unit Price</th>
                <th>Line Total</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item) => (
                <tr key={item.id}>
                  <td>#{item.productId}</td>
                  <td>{item.quantity}</td>
                  <td>{formatCurrency(item.unitPrice)}</td>
                  <td>{formatCurrency(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">No order items found.</p>
      )}

      <h3 style={{ fontSize: '0.95rem', margin: '1rem 0 0.5rem' }}>Status History</h3>
      {statusHistory.length > 0 ? (
        <ul className="timeline">
          {statusHistory.map((entry) => (
            <li key={entry.id}>
              <strong>{entry.toStatus}</strong>
              {entry.fromStatus ? ` (from ${entry.fromStatus})` : ''} —{' '}
              <span className="muted">{new Date(entry.createdAt).toLocaleString()}</span>
              {entry.note ? <div className="muted">{entry.note}</div> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No status history entries recorded.</p>
      )}
    </Modal>
  );
}
