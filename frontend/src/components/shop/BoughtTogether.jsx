import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import LazyImage from '../LazyImage';
import StarRating from '../StarRating';
import SaleBadge from '../SaleBadge';
import { formatPKR } from '../../utils/pricing';

/** Compact "bought together" list for one or two products, too few to fill a row of cards. */
const BoughtTogether = ({ products }) => {
  if (products.length === 0) return null;
  return (
    <section className="rail rail--light" aria-labelledby="together-title">
      <h2 id="together-title" className="rail-title">Frequently bought together</h2>
      <p className="rail-subtitle">From orders by other customers</p>
      <ul className={`mt-4 grid gap-3 ${products.length > 1 ? 'md:grid-cols-2' : ''}`}>
        {products.map((p) => (
          <li key={p._id}>
            <Link to={`/product/${p.slug || p._id}`} className="group flex h-full items-center gap-4 rounded-xl border border-[#EDE5DF] p-3 hover:border-[#5B1830]">
              <LazyImage src={p.image} optimizedImage={p.optimizedImage} alt="" sizes="88px" className="h-[88px] w-[88px] shrink-0 rounded-lg bg-white object-contain" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-medium leading-snug text-[#241A1D] group-hover:underline">{p.title}</span>
                <StarRating value={p.rating} count={p.reviewCount} size={13} className="text-xs" />
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[#5B1830]">{formatPKR(p.price)}</span>
                  <SaleBadge price={p.price} originalPrice={p.originalPrice} size="sm" />
                </span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-[#6B6163]" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default BoughtTogether;
