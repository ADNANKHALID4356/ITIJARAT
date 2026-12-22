import React, { useId, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import API from '../../api';
import { useAuth } from '../../contexts/AuthContext';

const COPY = {
  back_in_stock: { title: 'Email me when it is back', note: 'One email when this item is in stock again. Nothing else.', button: 'Notify me' },
  price_drop: { title: 'Tell me if the price drops', note: 'One email if the price goes below today’s. Nothing else.', button: 'Watch price' },
};

/**
 * Sign-up for a single back-in-stock or price-drop email.
 * Sold-out items show the form straight away; in-stock items show a small link that opens it.
 */
const ProductAlertForm = ({ productId, soldOut }) => {
  const type = soldOut ? 'back_in_stock' : 'price_drop';
  const copy = COPY[type];
  const { user } = useAuth();
  const id = useId();
  const [open, setOpen] = useState(soldOut);
  const [email, setEmail] = useState(user?.email || '');
  const [state, setState] = useState({ busy: false, done: false, error: '' });

  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, done: false, error: '' });
    try {
      await API.post('/product-alerts', { productId, email: email.trim(), type });
      setState({ busy: false, done: true, error: '' });
    } catch (err) {
      const status = err.response?.status;
      const message = status === 429
        ? 'Too many requests. Please wait a few minutes and try again.'
        : err.response?.data?.message || 'Could not save that right now. Please try again.';
      setState({ busy: false, done: false, error: message.replace(/\.$/, '') + '.' });
    }
  };

  if (state.done) {
    return (
      <p role="status" className="mt-4 flex items-start gap-2 rounded-lg bg-[#EAF4EE] px-4 py-3 text-sm text-[#1C6E49]">
        <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Done. We will email <strong>{email.trim()}</strong> {soldOut ? 'when it is back in stock' : 'if the price drops'}.</span>
      </p>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#5B1830] underline-offset-2 hover:underline">
        <Bell className="h-4 w-4" aria-hidden="true" /> {copy.title}
      </button>
    );
  }

  return (
    <form onSubmit={submit} noValidate className={`mt-4 rounded-xl border p-4 ${soldOut ? 'border-[#5B1830]/30 bg-[#FBF6F7]' : 'border-[#E8DED8]'}`} aria-labelledby={`${id}-t`}>
      <p id={`${id}-t`} className="flex items-center gap-2 font-semibold text-[#241A1D]"><Bell className="h-4 w-4 text-[#5B1830]" aria-hidden="true" />{copy.title}</p>
      <p id={`${id}-n`} className="mt-1 text-sm text-[#6B6163]">{copy.note}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <label htmlFor={`${id}-e`} className="sr-only">Email address</label>
        <input
          id={`${id}-e`}
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          aria-describedby={`${id}-n${state.error ? ` ${id}-x` : ''}`}
          aria-invalid={Boolean(state.error) || undefined}
          className="min-h-12 flex-1 rounded-lg border border-[#CFC2BA] px-3 text-[#241A1D] focus:border-[#5B1830] focus:outline-none focus:ring-2 focus:ring-[#5B1830]/25"
        />
        <button type="submit" disabled={state.busy} className="min-h-12 rounded-lg bg-[#5B1830] px-5 font-semibold text-white hover:bg-[#350A1B] disabled:opacity-60">
          {state.busy ? 'Saving…' : copy.button}
        </button>
      </div>
      {state.error && <p id={`${id}-x`} role="alert" className="mt-2 text-sm font-medium text-[#B3261E]">{state.error}</p>}
    </form>
  );
};

export default ProductAlertForm;
