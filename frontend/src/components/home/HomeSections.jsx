import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck } from 'lucide-react';
import { PROMISES } from '../../utils/promises';
import LazyImage from '../LazyImage';
import StarRating from '../StarRating';
import ProductCard from './ProductCard';
import Rail from './Rail';

const MIN_REVIEWS = 3; // one or two reviews look emptier than no section at all

export const categoryUrl = (name = '') =>
  `/category-group/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;

/** A row of identical product cards. A short row ends in a "View all" tile that fills the gap. */
export const ProductRow = ({ products = [], linkTo, title, ...rest }) => {
  const items = products.filter((p) => p && p._id);
  if (items.length === 0) return null;
  return (
    <Rail title={title} linkTo={linkTo} {...rest}>
      {items.map((p) => <ProductCard key={p._id} product={p} />)}
      {linkTo && (
        <Link to={linkTo} className="pc-more" aria-label={`View all: ${title}`}>
          <span>View all</span>
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </Link>
      )}
    </Rail>
  );
};

/** One slim line of the shop's promises under the header; swipes sideways on phones. */
export const PromiseRibbon = () => (
  <nav className="promise-ribbon" aria-label="Our promises">
    <ul>
      {PROMISES.map(({ icon, short, to }) => (
        <li key={to}>
          <Link to={to}>{React.createElement(icon, { className: 'h-4 w-4 shrink-0', strokeWidth: 1.8, 'aria-hidden': true })}{short}</Link>
        </li>
      ))}
    </ul>
  </nav>
);

export const CustomerReviews = ({ reviews = [] }) => {
  if (reviews.length < MIN_REVIEWS) return null;
  return (
    <Rail title="Latest customer reviews">
      {reviews.map((r) => (
        <article key={r._id} className="rv-card">
          <StarRating value={r.rating} size={16} />
          {r.title && <h3 className="rv-title">{r.title}</h3>}
          <p className="rv-text">{r.comment}</p>
          <p className="rv-author">
            {r.authorName}
            {r.verifiedPurchase && <span><BadgeCheck className="h-4 w-4" aria-hidden="true" /> Verified purchase</span>}
          </p>
          <Link to={`/product/${r.product.slug || r.product._id}`} className="rv-product">
            <LazyImage src={r.product.image} optimizedImage={r.product.optimizedImage} alt="" sizes="48px" className="h-12 w-12 rounded-md object-cover" />
            <span>{r.product.title}</span>
          </Link>
        </article>
      ))}
    </Rail>
  );
};

/** Same geometry as a real row, so nothing moves when data arrives. */
export const RowSkeleton = () => (
  <div className="rail rail--light" aria-hidden="true">
    <div className="rail-head"><div className="h-7 w-52 rounded bg-[#efe8e1]" /></div>
    <div className="rail-track" style={{ overflow: 'hidden' }}>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="pc-card"><div className="pc-media" /><div className="pc-body h-[146px]" /></div>
      ))}
    </div>
  </div>
);
