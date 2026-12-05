interface StatusBadgeProps {
  label: string;
  variant?: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
}

export function StatusBadge({ label, variant = 'neutral' }: StatusBadgeProps) {
  return (
    <span className={`badge badge-${variant}`}>
      {/^[A-Z_]+$/.test(label)
        ? label.charAt(0) + label.slice(1).toLowerCase().replaceAll('_', ' ')
        : label}
    </span>
  );
}
