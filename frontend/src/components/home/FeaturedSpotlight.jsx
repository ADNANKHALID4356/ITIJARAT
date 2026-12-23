import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import LazyImage from '../LazyImage';
import StarRating from '../StarRating';
import SaleBadge from '../SaleBadge';
import { formatPKR } from '../../utils/pricing';
import { ProductRow } from './HomeSections';

const TILES = 4; // phones show the first two (index.css)
const MAX_ITEMS = 8;

const productUrl = (p) => `/product/${p.slug || p._id}`;

const Price = ({ product }) => {
  const was = Number(product.originalPrice) || 0;
  return (
    <p className="fs-price">
      <span>{formatPKR(product.price)}</span>
      {was > product.price && <s><span className="sr-only">Previously </span>{formatPKR(was)}</s>}
      <SaleBadge price={product.price} originalPrice={was} className="fs-sale" />
    </p>
  );
};

/**
 * One large product beside smaller ones. The first product arranged in the
 * admin panel leads; the thumbnails let customers bring another one forward.
 */
const FeaturedSpotlight = ({ products = [] }) => {
  const items = products.filter((p) => p && p._id).slice(0, MAX_ITEMS);
  const [activeId, setActiveId] = useState(null);
  // Too few products to fill the layout: use a normal row in the same colours
  if (items.length <= TILES) return <ProductRow title="Featured Products" eyebrow="Chosen by our team" tone="sage" products={items} />;

  const active = items.find((p) => p._id === activeId) || items[0];
  const tiles = items.filter((p) => p !== active).slice(0, TILES);

  return (
    <section className="rail rail--sage" aria-label="Featured Products">
      <div className="rail-head">
        <div>
          <p className="rail-eyebrow">Chosen by our team</p>
          <h2 className="rail-title">Featured Products</h2>
        </div>
      </div>
      <div className="fs-grid">
        <article className="fs-main">
          <Link to={productUrl(active)} className="fs-photo" tabIndex={-1} aria-hidden="true">
            <LazyImage key={active._id} src={active.image} optimizedImage={active.optimizedImage} alt="" sizes="(min-width: 1024px) 36vw, 56vw" className="h-full w-full object-contain" />
          </Link>
          <div className="fs-body">
            <h3 className="fs-title"><Link to={productUrl(active)}>{active.title}</Link></h3>
            <StarRating value={active.rating} count={active.reviewCount} size={14} className="fs-rating" />
            {active.summary && <p className="fs-text">{active.summary}</p>}
            <Price product={active} />
            <Link to={productUrl(active)} className="fs-cta" aria-label={`Shop now: ${active.title}`}>
              Shop now <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </article>

        <div className="fs-tiles">
          {tiles.map((p) => (
            <Link key={p._id} to={productUrl(p)} className="fs-tile">
              <span className="fs-tile-photo">
                <SaleBadge price={p.price} originalPrice={p.originalPrice} className="pc-sale" />
                <LazyImage src={p.image} optimizedImage={p.optimizedImage} alt="" sizes="(min-width: 1024px) 18vw, 40vw" className="h-full w-full object-contain" />
              </span>
              <span className="fs-tile-body">
                <span className="fs-tile-title">{p.title}</span>
                <span className="fs-tile-price">{formatPKR(p.price)}</span>
              </span>
            </Link>
          ))}
        </div>

        <div className="fs-thumbs" role="group" aria-label="Choose the large product">
          {items.map((p) => (
            <button key={p._id} type="button" className="fs-thumb" aria-pressed={p === active} aria-label={`Show ${p.title}`} onClick={() => setActiveId(p._id)}>
              <LazyImage src={p.image} optimizedImage={p.optimizedImage} alt="" sizes="64px" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};

export default FeaturedSpotlight;
