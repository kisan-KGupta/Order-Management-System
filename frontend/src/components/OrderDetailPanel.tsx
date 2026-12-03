import type { Order, OrderStatusHistoryEntry } from '../types/api.ts';

interface OrderDetailPanelProps {
  order: Order;
  statusHistory: OrderStatusHistoryEntry[];
  onClose: () => void;
}

export function OrderDetailPanel({ order, statusHistory, onClose }: OrderDetailPanelProps) {
  return (
    <section className="card" aria-label={`Order ${order.id} details`}>
      <div className="btn-row" style={{ justifyContent: 'space-between' }}>
        <h3>
          Order #{order.id} — <span className="badge">{order.status}</span>
        </h3>
        <button type="button" className="btn btn-sm" onClick={onClose}>
          Close
        </button>
      </div>

      <p className="muted">
        Total: <strong>${order.totalAmount}</strong> | Placed:{' '}
        {new Date(order.createdAt).toLocaleString()}
        {order.customer ? ` | Customer: ${order.customer.fullName} (${order.customer.email})` : ''}
      </p>

      <h4>Items</h4>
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
                  <td>${item.unitPrice}</td>
                  <td>${item.lineTotal}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">No order items found.</p>
      )}

      <h4 style={{ marginTop: '1rem' }}>Tracking Timeline</h4>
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
    </section>
  );
}
