import React, { useId, useState } from 'react';
import { PackageSearch } from 'lucide-react';

const field = 'mt-1 w-full rounded-lg border border-[#D8C9C0] bg-white px-4 py-3 text-base text-[#241A1D] focus:border-[#5B1830] focus:outline-none focus:ring-1 focus:ring-[#5B1830]';

/**
 * Order number + email check, the usual way to find an order without an account.
 * With `orderNumber` given, only the email is asked for.
 */
const OrderLookupForm = ({ orderNumber, defaultNumber = '', error, busy, onSubmit, title = 'Find your order', intro }) => {
  const id = useId();
  const [number, setNumber] = useState(orderNumber || defaultNumber);
  const [email, setEmail] = useState('');

  const submit = (e) => {
    e.preventDefault();
    const num = number.trim().toUpperCase();
    if (num && email.trim()) onSubmit(num, email.trim());
  };

  return (
    <section className="mx-auto max-w-md rounded-2xl border border-[#E8DED8] bg-white p-6 sm:p-8" aria-labelledby={`${id}-title`}>
      <PackageSearch className="h-10 w-10 text-[#5B1830]" strokeWidth={1.5} aria-hidden="true" />
      <h1 id={`${id}-title`} className="mt-3 font-display text-2xl font-bold text-[#241A1D] sm:text-3xl">{title}</h1>
      <p className="mt-1 text-[#6B6163]">
        {intro || 'Enter your order number and the email address you used at checkout. Both are in your order confirmation email.'}
      </p>
      {error && <p role="alert" className="mt-4 rounded-lg border border-[#F0C9C9] bg-[#FDF2F2] px-4 py-3 text-sm text-[#8A1C1C]">{error}</p>}
      <form onSubmit={submit} className="mt-5 space-y-4">
        {!orderNumber && (
          <label className="block text-sm font-semibold text-[#241A1D]">
            Order number
            <input value={number} onChange={(e) => setNumber(e.target.value)} required autoComplete="off" spellCheck="false"
              placeholder="ORD-…" maxLength={40} className={field} />
          </label>
        )}
        <label className="block text-sm font-semibold text-[#241A1D]">
          Email address
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email"
            inputMode="email" maxLength={120} className={field} />
        </label>
        <button type="submit" disabled={busy}
          className="flex min-h-12 w-full items-center justify-center rounded-lg bg-[#5B1830] px-6 font-semibold text-white hover:bg-[#350A1B] disabled:opacity-60">
          {busy ? 'Checking…' : 'Show my order'}
        </button>
      </form>
    </section>
  );
};

export default OrderLookupForm;
