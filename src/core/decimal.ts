import Decimal from 'decimal.js';

// Configure Decimal for high financial and crypto precision
Decimal.set({ precision: 32, rounding: Decimal.ROUND_HALF_UP });

export const MASKED_STRING = '••••••';

export type DecimalSource = string | number | Decimal | null | undefined;

export function toDecimal(val: DecimalSource): Decimal {
  if (val === null || val === undefined || val === '') {
    return new Decimal(0);
  }
  if (val instanceof Decimal) {
    return val;
  }
  try {
    return new Decimal(val);
  } catch {
    return new Decimal(0);
  }
}

export function add(a: DecimalSource, b: DecimalSource): Decimal {
  return toDecimal(a).plus(toDecimal(b));
}

export function sub(a: DecimalSource, b: DecimalSource): Decimal {
  return toDecimal(a).minus(toDecimal(b));
}

export function mul(a: DecimalSource, b: DecimalSource): Decimal {
  return toDecimal(a).times(toDecimal(b));
}

export function div(a: DecimalSource, b: DecimalSource): Decimal {
  const divisor = toDecimal(b);
  if (divisor.isZero()) {
    return new Decimal(0);
  }
  return toDecimal(a).dividedBy(divisor);
}

export function isZero(val: DecimalSource): boolean {
  return toDecimal(val).isZero();
}

export function isPositive(val: DecimalSource): boolean {
  return toDecimal(val).greaterThan(0);
}

export function isNegative(val: DecimalSource): boolean {
  return toDecimal(val).lessThan(0);
}

export function formatCurrency(
  val: DecimalSource,
  currency: 'USD' | 'EUR' | 'GBP' = 'USD',
  isMasked: boolean = false
): string {
  if (isMasked) return MASKED_STRING;
  const dec = toDecimal(val);
  const symbolMap: Record<string, string> = {
    USD: '$',
    EUR: '€',
    GBP: '£',
  };
  const prefix = symbolMap[currency] || '$';
  const sign = dec.isNegative() ? '-' : '';
  const abs = dec.abs();

  // For very small fractions (< 0.01) show up to 4 decimals, else 2 decimals
  const decimals = abs.greaterThan(0) && abs.lessThan(0.01) ? 4 : 2;
  const numStr = abs.toFixed(decimals);
  const [intPart, fracPart] = numStr.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  return `${sign}${prefix}${formattedInt}${fracPart ? '.' + fracPart : ''}`;
}

export function formatCrypto(
  val: DecimalSource,
  maxDecimals: number = 8,
  isMasked: boolean = false
): string {
  if (isMasked) return MASKED_STRING;
  const dec = toDecimal(val);
  const sign = dec.isNegative() ? '-' : '';
  const abs = dec.abs();

  // Truncate trailing zeros up to maxDecimals
  const str = abs.toFixed(maxDecimals);
  // Remove unnecessary trailing zeros after decimal point
  const trimmed = str.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
  const [intPart, fracPart] = trimmed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  return `${sign}${formattedInt}${fracPart ? '.' + fracPart : ''}`;
}

export function formatPercentage(
  val: DecimalSource,
  isMasked: boolean = false,
  showSign: boolean = true
): string {
  if (isMasked) return MASKED_STRING;
  const dec = toDecimal(val);
  const sign = showSign && dec.greaterThan(0) ? '+' : '';
  return `${sign}${dec.toFixed(2)}%`;
}
