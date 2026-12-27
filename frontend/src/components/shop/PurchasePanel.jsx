import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, RotateCcw, ShieldCheck, ShoppingBag, Store, Truck } from 'lucide-react';
import StarRating from '../StarRating';
import SoldCount from '../SoldCount';
import ProductAlertForm from './ProductAlertForm';
import SaleBadge from '../SaleBadge';
import { discountPercent, formatPKR, FREE_SHIPPING_FROM } from '../../utils/pricing';
import { useSiteSettings } from '../../contexts/SiteSettingsContext';

const LOW_STOCK = 5;

const Fact = ({ icon, title, children, to }) => (
  <li className="flex gap-3 px-4 py-3">
    {React.createElement(icon, { className: 'mt-0.5 h-5 w-5 shrink-0 text-[#5B1830]', 'aria-hidden': true })}
    <span><strong className="block text-[#241A1D]">{title}</strong>{children}{to && <> <Link to={to} className="font-semibold text-[#5B1830] underline underline-offset-2">Details<span className="sr-only"> about {title.toLowerCase()}</span></Link></>}</span>
  </li>
);

/** Everything needed to decide and buy: title, rating, price, stock, size, quantity, delivery. */
const PurchasePanel = ({ product, adding, onAddToCart, onBuyNow }) => {
  const { checkout } = useSiteSettings();
  const codEnabled = Boolean(checkout?.cashOnDelivery?.enabled);
  const advanceEnabled = checkout?.advancePayment?.enabled !== false;
  const payFact = codEnabled && advanceEnabled
    ? ['Cash on delivery or pay in advance', 'Cash on delivery in Pakistan, or EasyPaisa, JazzCash or bank transfer']
    : codEnabled ? ['Cash on delivery', 'Pay the courier when your order arrives (Pakistan)']
      : ['Payment checked by our team', 'EasyPaisa, JazzCash or bank transfer'];
  const [quantity, setQuantity] = useState(1);
  const [size, setSize] = useState('');
  const [error, setError] = useState('');
  const [showBar, setShowBar] = useState(false);
  const actionsRef = useRef(null);
  const sizeRef = useRef(null);

  // `price` is what is charged; `originalPrice` is only the crossed-out old price.
  const price = Number(product.price) || 0;
  const was = Number(product.originalPrice) || 0;
  const saving = discountPercent(price, was);

  const sizes = product.hasSizes ? product.availableSizes || [] : [];
  const totalStock = Number(product.stock) || 0;
  const stock = size ? Math.min(Number(product.sizeStock?.[size]) || 0, totalStock) : totalStock;
  const soldOut = totalStock <= 0;
  const shippingFee = Number(product.shipping) || 0;
  const freeShipping = shippingFee === 0 || price >= FREE_SHIPPING_FROM;

  // On phones, keep the buy button reachable once the main ones scroll away.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setShowBar(!entry.isIntersecting && entry.boundingClientRect.top < 0));
    observer.observe(actionsRef.current);
    return () => observer.disconnect();
  }, []);

  const changeQuantity = (next) => setQuantity(Math.max(1, Math.min(Math.floor(next) || 1, stock || 1)));

  const act = (action) => {
    if (sizes.length > 0 && !size) {
      setError('Please choose a size first.');
      sizeRef.current?.scrollIntoView({ block: 'center' });
      return;
    }
    setError('');
    action({ quantity, size: size || null });
  };

  const step = 'flex h-11 w-11 items-center justify-center text-[#241A1D] hover:bg-[#F5EFEB] disabled:cursor-not-allowed disabled:opacity-35';
  const stockColour = soldOut ? 'text-[#B3261E]' : stock <= LOW_STOCK ? 'text-[#9A5B00]' : 'text-[#1C6E49]';

  return (
    <div>
      {product.brand && <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#8A5638]">{product.brand}</p>}
      <h1 className="mt-1 break-words font-display text-2xl font-bold leading-tight text-[#241A1D] lg:text-[2rem]">{product.title}</h1>
      <a href="#reviews" className="mt-2 inline-flex min-h-6 items-center text-sm text-[#5B1830] hover:underline">
        {product.reviewCount > 0
          ? <StarRating value={product.rating} count={product.reviewCount} size={17} showValue />
          : 'Write the first review'}
      </a>
      <SoldCount count={product.salesCount} className="ml-3 text-sm font-semibold text-[#C2185B]" />

      <div className="mt-4 border-t border-[#EDE5DF] pt-4">
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-3xl font-bold text-[#5B1830]">{formatPKR(price)}</span>
          {saving > 0 && (
            <>
              <s className="text-base text-[#766B6D]"><span className="sr-only">Previously </span>{formatPKR(was)}</s>
              <SaleBadge percent={saving} size="lg" className="self-center" />
            </>
          )}
        </p>
        {saving > 0 && <p className="mt-1 text-sm font-medium text-[#1C6E49]">You save {formatPKR(was - price)}</p>}
        {saving > 0 && product.promotion?.name && product.promotion.endsAt && new Date(product.promotion.endsAt) > new Date() && (
          <p className="mt-1 text-sm text-[#6B6163]">
            <span className="font-semibold text-[#5B1830]">{product.promotion.name}</span> · ends {new Date(product.promotion.endsAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
          </p>
        )}
      </div>

      <p className={`mt-4 flex items-center gap-2 text-sm font-semibold ${stockColour}`}>
        <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />
        {soldOut ? 'Out of stock' : stock <= LOW_STOCK ? `Only ${stock} left in stock` : 'In stock'}
      </p>

      {sizes.length > 0 && (
        <fieldset ref={sizeRef} className="mt-4">
          <legend className="text-sm font-semibold text-[#241A1D]">Size{size && `: ${size}`}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {sizes.map((s) => {
              const none = !(Number(product.sizeStock?.[s]) > 0);
              const look = size === s
                ? 'border-[#5B1830] bg-[#5B1830] text-white'
                : none
                  ? 'cursor-not-allowed border-[#E8DED8] bg-[#F5F1EE] text-[#766B6D] line-through'
                  : 'border-[#CFC2BA] text-[#241A1D] hover:border-[#5B1830]';
              return (
                <button
                  key={s}
                  type="button"
                  disabled={none}
                  aria-pressed={size === s}
                  title={none ? 'Out of stock' : undefined}
                  onClick={() => { setSize(s); setQuantity(1); setError(''); }}
                  className={`min-h-11 min-w-12 rounded-lg border px-3 text-sm font-semibold ${look}`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      {error && <p role="alert" className="mt-2 text-sm font-medium text-[#B3261E]">{error}</p>}

      <div ref={actionsRef} className="mt-4 space-y-3">
        {!soldOut && (
          <div className="flex items-center gap-3">
            <span id="qty-label" className="text-sm font-semibold text-[#241A1D]">Quantity</span>
            <div className="flex overflow-hidden rounded-lg border border-[#CFC2BA]">
              <button type="button" className={step} onClick={() => changeQuantity(quantity - 1)} disabled={quantity <= 1} aria-label="Decrease quantity"><Minus className="h-4 w-4" /></button>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max={stock}
                value={quantity}
                onChange={(e) => changeQuantity(Number(e.target.value))}
                aria-labelledby="qty-label"
                className="qty-input h-11 w-12 border-x border-[#CFC2BA] text-center font-semibold text-[#241A1D]"
              />
              <button type="button" className={step} onClick={() => changeQuantity(quantity + 1)} disabled={quantity >= stock} aria-label="Increase quantity"><Plus className="h-4 w-4" /></button>
            </div>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            disabled={soldOut || adding}
            onClick={() => act(onAddToCart)}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#5B1830] font-semibold text-white hover:bg-[#350A1B] disabled:cursor-not-allowed disabled:bg-[#E3DAD5] disabled:text-[#5F5557]"
          >
            <ShoppingBag className="h-5 w-5" aria-hidden="true" />{soldOut ? 'Out of stock' : adding ? 'Adding…' : 'Add to cart'}
          </button>
          {!soldOut && (
            <button type="button" onClick={() => act(onBuyNow)} className="min-h-12 rounded-lg border-2 border-[#5B1830] font-semibold text-[#5B1830] hover:bg-[#F4E9ED]">
              Buy now
            </button>
          )}
        </div>
      </div>
      <ProductAlertForm key={`${product._id}-${soldOut}`} productId={product._id} soldOut={soldOut} />

      <ul className="mt-5 divide-y divide-[#EDE5DF] rounded-xl border border-[#E8DED8] text-sm text-[#6B6163]">
        <Fact icon={Truck} title={freeShipping ? 'Free shipping' : `Shipping ${formatPKR(shippingFee)}`} to="/contact#faq-shipping">
          {product.vendor ? 'Usually 5–7 business days' : 'Usually 3–5 business days'}
          {!freeShipping && ` · free on orders of ${formatPKR(FREE_SHIPPING_FROM)} or more`}
        </Fact>
        <Fact icon={RotateCcw} title="30-day returns" to="/returns">On unused items in original packaging</Fact>
        <Fact icon={ShieldCheck} title={payFact[0]} to="/contact#faq-payment">{payFact[1]}</Fact>
        <Fact icon={Store} title={`Sold by ${product.vendor?.businessName || 'International Tijarat'}`} />
      </ul>

      {showBar && !soldOut && (
        <div
          className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-[#E8DED8] bg-white px-4 pt-3 shadow-[0_-4px_16px_rgb(53_10_27/0.1)] lg:hidden"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs text-[#6B6163]">{product.title}</span>
            <span className="block font-bold text-[#5B1830]">{formatPKR(price * quantity)}</span>
          </span>
          <button type="button" disabled={adding} onClick={() => act(onAddToCart)} className="min-h-12 shrink-0 rounded-lg bg-[#5B1830] px-6 font-semibold text-white disabled:opacity-60">
            {adding ? 'Adding…' : 'Add to cart'}
          </button>
        </div>
      )}
    </div>
  );
};

export default PurchasePanel;
