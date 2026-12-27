/**
 * How a product's sales count is shown to customers.
 *
 * Below 5 nothing is shown (a "1 sold" label hurts more than it helps).
 * Up to 999 the exact number; from 1,000 rounded DOWN, so it never
 * overstates: 1,000-1,099 -> "1k+", 1,550 -> "1.5k+", 12,400 -> "12k+",
 * 2,300,000 -> "2.3M+".
 */
export const SOLD_MIN_SHOWN = 5;

const compact = (n, unit, suffix) => {
  const scaled = n / unit;
  const value = scaled >= 10 ? Math.floor(scaled) : Math.floor(scaled * 10) / 10;
  return `${String(value).replace(/\.0$/, '')}${suffix}+`;
};

export const formatSold = (count) => {
  const n = Math.floor(Number(count) || 0);
  if (n < SOLD_MIN_SHOWN) return null;
  if (n < 1000) return String(n);
  if (n < 1000000) return compact(n, 1000, 'k');
  return compact(n, 1000000, 'M');
};
