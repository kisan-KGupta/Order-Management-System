const MONEY_PATTERN = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;

/**
 * Parses a decimal monetary value (string or number) into integer cents
 * using string manipulation so IEEE-754 floating-point rounding never occurs.
 */
export function parseMoneyToCents(input: string | number): bigint {
  const raw = typeof input === 'number' ? String(input) : input.trim();
  if (!MONEY_PATTERN.test(raw)) {
    throw new Error('Invalid monetary amount');
  }

  const [wholePart = '0', fracPart = ''] = raw.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  return BigInt(wholePart) * 100n + BigInt(paddedFrac);
}

/**
 * Formats non-negative integer cents as a fixed 2-decimal string (e.g. "19.99")
 * matching PostgreSQL NUMERIC(12, 2).
 */
export function formatCentsToMoney(cents: bigint): string {
  if (cents < 0n) {
    throw new Error('Monetary amount cannot be negative');
  }

  const whole = cents / 100n;
  const frac = (cents % 100n).toString().padStart(2, '0');
  return `${whole}.${frac}`;
}

export function normalizePositiveMoney(input: string | number): string {
  const cents = parseMoneyToCents(input);
  if (cents <= 0n) {
    throw new Error('Price must be greater than zero');
  }
  return formatCentsToMoney(cents);
}
