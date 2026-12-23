import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import API from '../../api.js';
import { orderAccessHeaders } from '../../utils/orderAccess';
import { formatPKR } from '../../utils/pricing';

const STEPS = ['requested', 'approved', 'received', 'refunded'];
const STATUS_TEXT = {
  requested: ['Return requested', 'We are reviewing your request and will email you the next step.'],
  approved: ['Return approved', 'Pack the items in their original packaging. We will contact you to arrange the pickup or tell you where to send them.'],
  received: ['Items received', 'We are checking the items. Your refund follows once the check is complete.'],
  refunded: ['Refund sent', 'It can take a few working days to appear in your bank or wallet.'],
  rejected: ['Return not approved', 'See the note from our team below.'],
};
const dateText = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * The order page's returns section: the request status if there is one,
 * otherwise a "Request a return" form while the 30-day window is open.
 */
const ReturnPanel = ({ order, className = '' }) => {
  const orderNumber = order.orderNumber;
  const queryClient = useQueryClient();
  const queryKey = ['order-return', orderNumber];
  const { data } = useQuery({
    queryKey,
    queryFn: async () => (await API.get(`/orders/${encodeURIComponent(orderNumber)}/return`, { headers: orderAccessHeaders(orderNumber) })).data.data,
    enabled: order.status === 'delivered' || Boolean(order.returnRequest?.status),
  });

  const [open, setOpen] = useState(false);
  const lines = (order.cart || []).filter((i) => !String(i.status || '').startsWith('cancelled'));
  const [picked, setPicked] = useState(() => Object.fromEntries(lines.map((i) => [String(i.productId || i.product), i.quantity])));
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [formError, setFormError] = useState('');

  const send = useMutation({
    mutationFn: (body) => API.post(`/orders/${encodeURIComponent(orderNumber)}/return`, body, { headers: orderAccessHeaders(orderNumber) }),
    onSuccess: (res) => { queryClient.setQueryData(queryKey, (old) => ({ ...old, ...res.data.data })); setOpen(false); },
    onError: (err) => setFormError(err.response?.data?.message || 'Could not send your request. Please try again.'),
  });

  if (!data) return null;
  const card = `rounded-2xl border border-[#E8DED8] bg-white p-5 sm:p-6 ${className}`;
  const request = data.request;

  if (request) {
    const [title, text] = STATUS_TEXT[request.status] || ['Return', ''];
    const reached = STEPS.indexOf(request.status);
    return (
      <section className={card} aria-labelledby="return-title">
        <h2 id="return-title" className="flex items-center gap-2 font-body text-lg font-bold text-[#241A1D]"><RotateCcw className="h-5 w-5 text-[#5B1830]" aria-hidden="true" />{title}</h2>
        <p className="mt-1 text-sm text-[#6B6163]">{text}</p>
        {request.status !== 'rejected' && (
          <ol className="mt-4 grid grid-cols-4 gap-1 text-center text-xs font-semibold" aria-label="Return progress">
            {STEPS.map((s, i) => (
              <li key={s} aria-current={i === reached ? 'step' : undefined} className={`rounded-full py-1.5 ${i <= reached ? 'bg-[#5B1830] text-white' : 'bg-[#F4E9ED] text-[#6B6163]'}`}>
                {['Requested', 'Approved', 'Received', 'Refunded'][i]}
              </li>
            ))}
          </ol>
        )}
        <dl className="mt-4 space-y-1 text-sm text-[#4B4143]">
          <div><dt className="inline font-semibold">Items: </dt><dd className="inline">{request.items.map((i) => `${i.title} × ${i.quantity}`).join(', ')}</dd></div>
          <div><dt className="inline font-semibold">Reason: </dt><dd className="inline">{request.reasonLabel}</dd></div>
          <div><dt className="inline font-semibold">{request.status === 'refunded' ? 'Refunded: ' : 'Estimated refund: '}</dt><dd className="inline">{formatPKR(request.refundAmount ?? request.estimatedRefund)}</dd></div>
        </dl>
        {request.customerNote && <p className="mt-3 rounded-lg bg-[#F4E9ED] px-4 py-3 text-sm text-[#4B1428]"><strong>Note from our team:</strong> {request.customerNote}</p>}
      </section>
    );
  }

  if (!data.canRequest) {
    return order.status === 'delivered'
      ? <p className={`text-sm text-[#6B6163] ${className}`}>{data.unavailableReason}. <Link to="/returns" className="font-semibold text-[#5B1830] underline underline-offset-2">Returns policy</Link></p>
      : null;
  }

  const submit = (e) => {
    e.preventDefault();
    setFormError('');
    const items = Object.entries(picked).filter(([, q]) => q > 0).map(([productId, quantity]) => ({ productId, quantity }));
    if (!items.length) return setFormError('Choose at least one item to return');
    if (!reason) return setFormError('Choose a reason for the return');
    if (reason === 'other' && !details.trim()) return setFormError('Tell us a little about the problem');
    return send.mutate({ items, reason, details: details.trim() });
  };

  return (
    <section className={card} aria-labelledby="return-title">
      <h2 id="return-title" className="flex items-center gap-2 font-body text-lg font-bold text-[#241A1D]"><RotateCcw className="h-5 w-5 text-[#5B1830]" aria-hidden="true" />Returns</h2>
      <p className="mt-1 text-sm text-[#6B6163]">
        You can ask to return unused items until <strong className="text-[#241A1D]">{dateText(data.deadline)}</strong>. <Link to="/returns" className="font-semibold text-[#5B1830] underline underline-offset-2">How returns work</Link>
      </p>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="mt-4 min-h-11 rounded-lg border border-[#5B1830] px-5 font-semibold text-[#5B1830] hover:bg-[#F4E9ED] print:hidden">Request a return</button>
      ) : (
        <form onSubmit={submit} noValidate className="mt-4 space-y-4">
          <fieldset>
            <legend className="text-sm font-semibold text-[#241A1D]">Which items?</legend>
            <ul className="mt-2 space-y-2">
              {lines.map((line) => {
                const id = String(line.productId || line.product);
                return (
                  <li key={id} className="flex items-center gap-3 text-sm">
                    <input id={`rt-${id}`} type="checkbox" checked={picked[id] > 0} onChange={(e) => setPicked((p) => ({ ...p, [id]: e.target.checked ? line.quantity : 0 }))} className="h-4 w-4 accent-[#5B1830]" />
                    <label htmlFor={`rt-${id}`} className="flex-1 text-[#241A1D]">{line.title}</label>
                    {line.quantity > 1 && picked[id] > 0 && (
                      <select aria-label={`How many of ${line.title}`} value={picked[id]} onChange={(e) => setPicked((p) => ({ ...p, [id]: Number(e.target.value) }))} className="h-9 rounded-md border border-[#CFC2BA] px-2">
                        {Array.from({ length: line.quantity }, (_, n) => <option key={n + 1} value={n + 1}>{n + 1}</option>)}
                      </select>
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>
          <div>
            <label htmlFor="rt-reason" className="text-sm font-semibold text-[#241A1D]">Reason</label>
            <select id="rt-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1.5 h-11 w-full rounded-lg border border-[#CFC2BA] bg-white px-3">
              <option value="">Choose a reason</option>
              {Object.entries(data.reasons || {}).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="rt-details" className="text-sm font-semibold text-[#241A1D]">Details <span className="font-normal text-[#6B6163]">{reason === 'other' ? '' : '(optional)'}</span></label>
            <textarea id="rt-details" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} className="mt-1.5 w-full rounded-lg border border-[#CFC2BA] p-3" placeholder="For damaged or wrong items, tell us what you see" />
          </div>
          {formError && <p role="alert" className="rounded-lg border border-[#E9B9B5] bg-[#FDF1F0] px-4 py-3 text-sm font-medium text-[#8C1D18]">{formError}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={send.isPending} className="min-h-11 rounded-lg bg-[#5B1830] px-5 font-semibold text-white hover:bg-[#350A1B] disabled:opacity-60">{send.isPending ? 'Sending…' : 'Send return request'}</button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-lg px-4 font-semibold text-[#5B1830] hover:bg-[#F4E9ED]">Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
};

export default ReturnPanel;
