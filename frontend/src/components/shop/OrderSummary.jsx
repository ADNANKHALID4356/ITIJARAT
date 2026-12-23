import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import LazyImage from '../LazyImage';
import { formatPKR, FREE_SHIPPING_FROM, lineTotal } from '../../utils/pricing';

const Rows = ({ items, totals, onRemove, editable }) => (
  <>
    <ul className="divide-y divide-[#EDE5DF]">
      {items.map((item, i) => {
        const p = item.productData || item;
        return (
          <li key={`${p._id}-${item.selectedSize || i}`} className="flex gap-3 py-3">
            <LazyImage src={p.image || p.images?.[0]} optimizedImage={p.optimizedImage} alt="" sizes="64px" className="h-16 w-16 shrink-0 rounded-lg border border-[#EDE5DF] bg-white object-contain" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="line-clamp-2 font-medium leading-snug text-[#241A1D]">{p.title || p.name}</p>
              <p className="mt-0.5 text-[#6B6163]">Quantity {item.quantity || 1}{item.selectedSize && ` · Size ${item.selectedSize}`}</p>
              {editable && onRemove && items.length > 1 && (
                <button type="button" onClick={() => onRemove(i)} aria-label={`Remove ${p.title || p.name}`} className="py-1 font-semibold text-[#5B1830] hover:underline">Remove</button>
              )}
            </div>
            <p className="whitespace-nowrap text-sm font-semibold text-[#241A1D]">{formatPKR(lineTotal(item))}</p>
          </li>
        );
      })}
    </ul>
    <dl className="space-y-2 border-t border-[#EDE5DF] pt-4 text-sm [&>div]:flex [&>div]:justify-between">
      <div><dt className="text-[#6B6163]">Subtotal</dt><dd className="text-[#241A1D]">{formatPKR(totals.subtotal)}</dd></div>
      <div><dt className="text-[#6B6163]">Shipping</dt><dd className={totals.shipping ? 'text-[#241A1D]' : 'font-semibold text-[#1C6E49]'}>{totals.shipping ? formatPKR(totals.shipping) : 'Free'}</dd></div>
      <div className="border-t border-[#EDE5DF] pt-3 text-lg font-bold text-[#241A1D]"><dt>Total</dt><dd className="text-[#5B1830]">{formatPKR(totals.total)}</dd></div>
    </dl>
    {totals.shipping > 0 && (
      <p className="mt-3 rounded-lg bg-[#F0F8F4] px-3 py-2 text-sm text-[#1C5B3D]">Add {formatPKR(FREE_SHIPPING_FROM - totals.subtotal)} more for free shipping.</p>
    )}
  </>
);

/** Items and totals beside the checkout form; folded into one line on phones. */
const OrderSummary = (props) => {
  const { items, totals, editable, onRemove } = props;
  const count = items.reduce((n, i) => n + (i.quantity || 1), 0);
  const editLink = editable && !onRemove && <Link to="/cart" className="text-sm font-semibold text-[#5B1830] hover:underline">Edit cart</Link>;
  return (
    <>
      <details className="group rounded-2xl border border-[#E8DED8] bg-white lg:hidden">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-[#241A1D]">
            Order summary ({count}) <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          </span>
          <span className="text-lg font-bold text-[#5B1830]">{formatPKR(totals.total)}</span>
        </summary>
        <div className="border-t border-[#EDE5DF] px-4 pb-4 pt-1">{editLink && <p className="pt-2 text-right">{editLink}</p>}<Rows {...props} /></div>
      </details>
      <section aria-labelledby="summary-title" className="hidden rounded-2xl border border-[#E8DED8] bg-white p-6 lg:block">
        <div className="flex items-baseline justify-between">
          <h2 id="summary-title" className="font-body text-lg font-bold text-[#241A1D]">Order summary ({count})</h2>
          {editLink}
        </div>
        <Rows {...props} />
      </section>
    </>
  );
};

export default OrderSummary;
