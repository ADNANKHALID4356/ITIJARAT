import React from 'react';
import { formatSold } from '../utils/salesCount';

/** "120 sold" next to a product's rating. Renders nothing below 5 sales. */
const SoldCount = ({ count, className = '' }) => {
  const text = formatSold(count);
  if (!text) return null;
  return <span className={`whitespace-nowrap ${className}`}>{text} sold</span>;
};

export default SoldCount;
