import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, X } from 'lucide-react';
import { useCart } from '../../contexts/CartContext';
import LazyImage from '../LazyImage';
import CartSuggestions from './CartSuggestions';
import { formatPKR, FREE_SHIPPING_FROM, getTotals } from '../../utils/pricing';

/**
 * Opens after "Add to cart" on a product page: confirms the item, shows the
 * running total and suggests add-ons. A native dialog, so focus stays inside
 * and Escape closes it. Side panel on desktop, bottom sheet on phones.
 */
const AddedToCartPanel = ({ added, onClose }) => {
  const navigate = useNavigate();
  const { cartItems, cartStats, addToCart } = useCart();
  const ref = useRef(null);
  const checkoutRef = useRef(null);

  useEffect(() => {
    ref.current.showModal();
    checkoutRef.current.focus({ focusVisible: false }); // the dialog would pick the close button
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  const go = (path) => { onClose(); navigate(path); };
  const { product, quantity, size } = added;
  const { subtotal, shipping } = getTotals(cartItems);
  const ids = [product._id, ...cartItems.map((i) => i.productData?._id || i._id)].filter(Boolean);
  const secondary = 'rounded-lg border border-[#D8C9C0] py-2.5 hover:bg-[#FAF7F3]';

  return (
    <dialog
      ref={ref}
      className="cart-panel"
      aria-labelledby="cart-panel-title"
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
    >
      <div className="flex max-h-[inherit] flex-col md:h-full">
        <div className="flex items-center justify-between border-b border-[#EDE5DF] px-5 py-4">
          <h2 id="cart-panel-title" className="flex items-center gap-2 font-body text-lg font-bold text-[#1C6E49]">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Added to your cart
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 rounded-full p-2 text-[#6B6163] hover:bg-[#F5EFEB]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="flex items-center gap-3 rounded-xl bg-[#FAF7F3] p-3">
            <LazyImage src={product.image || product.images?.[0]} optimizedImage={product.optimizedImage} alt="" sizes="72px" className="h-[72px] w-[72px] rounded-lg bg-white object-contain" />
            <div className="min-w-0">
              <p className="line-clamp-2 text-sm font-semibold text-[#241A1D]">{product.title}</p>
              <p className="mt-0.5 text-sm text-[#6B6163]">
                Quantity {quantity}{size ? ` · Size ${size}` : ''} · <span className="font-semibold text-[#5B1830]">{formatPKR(product.price * quantity)}</span>
              </p>
            </div>
          </div>
          <div className="mt-5">
            <CartSuggestions
              productIds={ids}
              title="Goes well with your cart"
              note={shipping > 0 ? `Add ${formatPKR(FREE_SHIPPING_FROM - subtotal)} more for free shipping.` : undefined}
              onAdd={(p) => addToCart(p, 1, null, { silent: true })}
              onNavigate={onClose}
            />
          </div>
        </div>

        <div className="border-t border-[#EDE5DF] px-5 py-4">
          <p className="flex justify-between text-base font-bold text-[#241A1D]">
            <span>Cart subtotal ({cartStats.totalItems})</span><span>{formatPKR(subtotal)}</span>
          </p>
          <button
            type="button"
            ref={checkoutRef}
            onClick={() => { localStorage.removeItem('buyNowItem'); go('/checkout'); }}
            className="mt-3 w-full rounded-lg bg-[#5B1830] py-3 font-semibold text-white hover:bg-[#350A1B]"
          >
            Go to checkout
          </button>
          <div className="mt-2 grid grid-cols-2 gap-2 text-sm font-semibold text-[#5B1830]">
            <button type="button" onClick={() => go('/cart')} className={secondary}>View cart</button>
            <button type="button" onClick={onClose} className={secondary}>Keep shopping</button>
          </div>
        </div>
      </div>
    </dialog>
  );
};

export default AddedToCartPanel;
