const nprFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function toCents(amount: string | number): number {
  const raw = typeof amount === 'number' ? amount.toFixed(2) : amount.trim();
  const [whole = '0', frac = ''] = raw.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0').slice(0, 2));
}

export function formatCents(cents: number): string {
  return `Rs. ${nprFormatter.format(cents / 100)}`;
}

export function formatCurrency(amount: string | number): string {
  const numeric = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(numeric)) {
    return 'Rs. 0.00';
  }
  return `Rs. ${nprFormatter.format(numeric)}`;
}
