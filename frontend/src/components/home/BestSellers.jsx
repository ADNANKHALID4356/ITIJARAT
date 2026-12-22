import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import ProductCard from './ProductCard';
import { bestSellerBadge, bestSellerSubtitle } from '../../utils/bestSellers';

const MAX_ITEMS = 6; // fills 3 columns on desktop and 2 on phones without gaps
const IMAGE_SIZES = '(min-width: 1024px) 16vw, 46vw';

/**
 * Dark "espresso and gold" section. "#1 Best seller" appears only on products
 * with real sales (salesRank); the admin's picks say "Popular choice".
 */
const BestSellers = ({ products = [] }) => {
  const items = products.filter((p) => p && p._id).slice(0, MAX_ITEMS);
  if (items.length === 0) return null;
  return (
    <section className="rail rail--espresso" aria-label="Best Sellers">
      <div className="rail-head">
        <div>
          <p className="rail-eyebrow">Customer favourites</p>
          <h2 className="rail-title">Best Sellers</h2>
          <p className="rail-subtitle">{bestSellerSubtitle(items)}</p>
        </div>
        <Link to="/best-sellers" className="rail-link" aria-label="See all best sellers">
          See all <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      <div className="bs-grid">
        {items.map((p) => (
          <ProductCard key={p._id} product={p} sizes={IMAGE_SIZES} badge={bestSellerBadge(p)} />
        ))}
      </div>
    </section>
  );
};

export default BestSellers;
