import React from 'react';

const STAR = 'M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z';

const Row = ({ size, className }) => (
  <svg width={size * 5} height={size} viewBox="0 0 120 24" className={className} aria-hidden="true">
    {[0, 1, 2, 3, 4].map((i) => <path key={i} d={STAR} transform={`translate(${i * 24} 0)`} fill="currentColor" />)}
  </svg>
);

/** Read-only stars with partial fill (4.3 really shows 4.3). Renders nothing without ratings. */
const StarRating = ({ value, count, size = 14, showValue = false, className = '' }) => {
  const rating = Math.min(5, Math.max(0, Number(value) || 0));
  if (rating === 0) return null;
  const label = `Rated ${rating.toFixed(1)} out of 5${count ? ` from ${count} review${count === 1 ? '' : 's'}` : ''}`;
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`} role="img" aria-label={label}>
      <span className="relative inline-block flex-shrink-0" style={{ width: size * 5, height: size }}>
        <Row size={size} className="absolute left-0 top-0 text-[#DDD2CB]" />
        <span className="absolute left-0 top-0 h-full overflow-hidden" style={{ width: `${rating * 20}%` }}>
          <Row size={size} className="max-w-none text-[#C98A1B]" />
        </span>
      </span>
      {showValue && <span className="font-semibold">{rating.toFixed(1)}</span>}
      {count > 0 && <span className="text-[0.92em] opacity-75">({count.toLocaleString()})</span>}
    </span>
  );
};

export default StarRating;
