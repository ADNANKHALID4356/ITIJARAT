import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import API from '../../api';
import LazyImage from '../LazyImage';
import StarRating from '../StarRating';
import SaleBadge from '../SaleBadge';
import { formatPKR } from '../../utils/pricing';

/**
 * One-tap add-ons that go with the given products.
 * `onAdd(product)` resolves to { success, error }.
 */
const CartSuggestions = ({ productIds, onAdd, title, note, max = 4, onNavigate }) => {
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState(null);
  const ids = [...new Set(productIds)].sort().join(',');

  const { data: products = [] } = useQuery({
    queryKey: ['cart-suggestions', ids],
    queryFn: async () => (await API.get('/recommendations/cart', { params: { ids } })).data.products,
    enabled: ids.length > 0,
    staleTime: 60 * 1000,
    placeholderData: keepPreviousData
  });

  const add = async (product) => {
    setBusyId(product._id);
    const result = await onAdd(product);
    setMessage(result?.success
      ? { text: `${product.title} added.` }
      : { error: true, text: result?.error || 'Could not add this item.' });
    setBusyId(null);
  };

  const shown = products.filter((p) => !productIds.includes(p._id)).slice(0, max);
  if (shown.length === 0 && !message) return null;

  return (
    <section aria-label={title}>
      <h2 className="font-body text-base font-bold text-[#241A1D]">{title}</h2>
      {note && <p className="mt-0.5 text-sm text-[#6B6163]">{note}</p>}
      <p role="status" className={message ? `mt-2 text-sm font-medium ${message.error ? 'text-[#B3261E]' : 'text-[#1C6E49]'}` : 'sr-only'}>
        {message?.text}
      </p>
      <ul className="mt-2 divide-y divide-[#EDE5DF]">
        {shown.map((p) => (
          <li key={p._id} className="flex items-center gap-3 py-3">
            <Link to={`/product/${p.slug || p._id}`} onClick={onNavigate} tabIndex={-1} aria-hidden="true" className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-[#EDE5DF] bg-white">
              <LazyImage src={p.image} optimizedImage={p.optimizedImage} alt="" sizes="64px" className="h-full w-full object-contain" />
            </Link>
            <div className="min-w-0 flex-1">
              <Link to={`/product/${p.slug || p._id}`} onClick={onNavigate} className="line-clamp-2 text-sm font-medium leading-snug text-[#241A1D] hover:text-[#5B1830] hover:underline">
                {p.title}
              </Link>
              <StarRating value={p.rating} count={p.reviewCount} size={12} className="text-xs" />
              <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#5B1830]">
                {formatPKR(p.price)}
                <SaleBadge price={p.price} originalPrice={p.originalPrice} size="sm" />
              </p>
            </div>
            <button
              type="button"
              onClick={() => add(p)}
              disabled={busyId !== null}
              aria-label={`Add ${p.title}`}
              className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg border border-[#5B1830] px-3 text-sm font-semibold text-[#5B1830] hover:bg-[#5B1830] hover:text-white disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />{busyId === p._id ? 'Adding…' : 'Add'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default CartSuggestions;
