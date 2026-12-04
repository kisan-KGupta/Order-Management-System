interface StatusBadgeProps {
  label: string;
  variant?: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
}

export function StatusBadge({ label, variant = 'neutral' }: StatusBadgeProps) {
  return <span className={`badge badge-${variant}`}>{label}</span>;
}

export function getOrderStatusVariant(
  status: string,
): 'neutral' | 'info' | 'success' | 'warning' | 'danger' {
  switch (status) {
    case 'PENDING':
      return 'warning';
    case 'CONFIRMED':
      return 'info';
    case 'SHIPPED':
      return 'info';
    case 'DELIVERED':
      return 'success';
    case 'CANCELLED':
      return 'danger';
    default:
      return 'neutral';
  }
}
