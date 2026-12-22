import React from 'react';
import { discountPercent } from '../utils/pricing';

/**
 * The one sale badge used wherever a product is shown: deep burgundy with cream text.
 * Pass `percent` when the API already gives one, or `price` and `originalPrice` to work it out.
 * Sizes: `sm` (search suggestions), `md` (cards, the default) and `lg` (the product page).
 * Positioning belongs to the caller, through `className`.
 */
const SaleBadge = ({ percent, price, originalPrice, size = 'md', className = '' }) => {
  const value = Math.round(Number(percent ?? discountPercent(price, originalPrice)) || 0);
  if (value <= 0 || value >= 100) return null;
  return (
    <span className={`sale-badge sale-badge--${size} ${className}`.trim()}>
      <span aria-hidden="true">-{value}%</span>
      <span className="sr-only">{value}% off</span>
    </span>
  );
};

export default SaleBadge;
