import React, { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import { useCart } from '../../contexts/CartContext';
import LazyImage from '../LazyImage';
import StarRating from '../StarRating';
import SoldCount from '../SoldCount';
import SaleBadge from '../SaleBadge';
import { discountPercent, formatPKR } from '../../utils/pricing';

const IMAGE_SIZES = '(min-width: 1536px) 16vw, (min-width: 1024px) 20vw, (min-width: 768px) 28vw, (min-width: 640px) 36vw, 46vw';

/**
 * The one product card used by every homepage row: same size, whole product
 * visible, always name + price. `price` is what is charged; `originalPrice`
 * is only the crossed-out previous price.
 */
const ProductCard = ({ product, badge, sizes = IMAGE_SIZES }) => {
  const { addToCart } = useCart();
  const [adding, setAdding] = useState(false);

  const url = `/product/${product.slug || product._id}`;
  const price = Number(product.price) || 0;
  const was = Number(product.originalPrice) || 0;
  const saving = discountPercent(price, was);
  const soldOut = Number(product.stock) <= 0;

  const add = async () => {
    setAdding(true);
    try { await addToCart(product, 1); } finally { setAdding(false); }
  };

  const action = 'pc-action';
  return (
    <article className="pc-card">
      <Link to={url} className="pc-media" tabIndex={-1} aria-hidden="true">
        <LazyImage
          src={product.image}
          optimizedImage={product.optimizedImage}
          alt=""
          sizes={sizes}
          className={`h-full w-full object-contain ${soldOut ? 'opacity-60' : ''}`}
        />
        {badge && <span className="pc-badge pc-badge--rank">{badge}</span>}
        <SaleBadge percent={saving} className="pc-sale" />
      </Link>
      <div className="pc-body">
        <h3 className="pc-title"><Link to={url}>{product.title}</Link></h3>
        {/* Fixed-height line, so cards with and without reviews stay aligned */}
        <div className="pc-rating">
          <StarRating value={product.rating} count={product.reviewCount} size={13} />
          <SoldCount count={product.salesCount} className="pc-sold" />
        </div>
        <p className="pc-price">
          <span>{formatPKR(price)}</span>
          {saving > 0 && <s><span className="sr-only">Previously </span>{formatPKR(was)}</s>}
        </p>
        {soldOut ? (
          <span className={`${action} pc-action--off`}>Out of stock</span>
        ) : product.hasSizes ? (
          <Link to={url} className={action}>Choose size</Link>
        ) : (
          <button type="button" className={action} onClick={add} disabled={adding} aria-label={`Add ${product.title} to cart`}>
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            {adding ? 'Adding…' : 'Add to cart'}
          </button>
        )}
      </div>
    </article>
  );
};

export default memo(ProductCard);
