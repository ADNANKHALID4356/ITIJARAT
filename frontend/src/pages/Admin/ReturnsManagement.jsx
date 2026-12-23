import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, AlertCircle, CheckCircle } from 'lucide-react';
import { useAdminAuth } from '../../contexts/AdminAuthContext';

const TABS = [
  ['requested', 'To review'],
  ['approved', 'Approved'],
  ['received', 'Received'],
  ['refunded', 'Refunded'],
  ['rejected', 'Rejected'],
  ['', 'All'],
];
const BADGE = {
  requested: 'bg-amber-50 text-amber-800 border-amber-200',
  approved: 'bg-blue-50 text-blue-800 border-blue-200',
  received: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  refunded: 'bg-green-50 text-green-800 border-green-200',
  rejected: 'bg-red-50 text-red-800 border-red-200',
};
const ACTION = {
  approved: ['Approve', 'bg-blue-600 hover:bg-blue-700 text-white'],
  rejected: ['Reject', 'bg-white border border-red-300 text-red-700 hover:bg-red-50'],
  received: ['Mark items received', 'bg-indigo-600 hover:bg-indigo-700 text-white'],
  refunded: ['Mark refunded', 'bg-green-600 hover:bg-green-700 text-white'],
};
const pkr = (n) => `PKR ${Number(n || 0).toLocaleString('en-PK')}`;
const when = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

/** One return request with the decisions allowed from its current status. */
const ReturnRow = ({ item, onDecide }) => {
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState(String(item.estimatedRefund ?? ''));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const decide = async (status) => {
    setError('');
    if (status === 'rejected' && !note.trim()) return setError('Write a note telling the customer why.');
    setBusy(status);
    try {
      await onDecide(item.orderId, { status, customerNote: note.trim() || undefined, refundAmount: status === 'refunded' ? amount : undefined });
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save. Please try again.');
    } finally {
      setBusy('');
    }
  };

  return (
    <li className="bg-white rounded-xl border border-gray-200 p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-gray-900">{item.orderNumber}</p>
          <p className="text-sm text-gray-600">{item.customer} · {item.email}{item.phone ? ` · ${item.phone}` : ''}</p>
        </div>
        <span className={`text-xs px-2.5 py-1 rounded-full border font-semibold capitalize ${BADGE[item.status] || ''}`}>{item.status}</span>
      </div>
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div><dt className="inline text-gray-500">Items: </dt><dd className="inline text-gray-900">{item.items.map((i) => `${i.title} × ${i.quantity}`).join(', ')}</dd></div>
        <div><dt className="inline text-gray-500">Reason: </dt><dd className="inline text-gray-900">{item.reasonLabel}</dd></div>
        <div><dt className="inline text-gray-500">Requested: </dt><dd className="inline text-gray-900">{when(item.requestedAt)} (delivered {when(item.deliveredAt)})</dd></div>
        <div><dt className="inline text-gray-500">Paid by: </dt><dd className="inline text-gray-900">{item.paymentMethod === 'cash_on_delivery' ? 'Cash on delivery' : 'Advance payment'} · order {pkr(item.totalAmount)}</dd></div>
        <div><dt className="inline text-gray-500">{item.status === 'refunded' ? 'Refunded: ' : 'Estimated refund: '}</dt><dd className="inline font-semibold text-gray-900">{pkr(item.refundAmount ?? item.estimatedRefund)}</dd></div>
      </dl>
      {item.details && <p className="text-sm bg-gray-50 rounded-lg p-3 text-gray-800"><span className="font-semibold">Customer wrote:</span> {item.details}</p>}
      {item.customerNote && <p className="text-sm bg-blue-50 rounded-lg p-3 text-blue-900"><span className="font-semibold">Note sent to customer:</span> {item.customerNote}</p>}

      {item.nextStatuses.length > 0 && (
        <div className="border-t border-gray-100 pt-3 space-y-3">
          <label className="block text-sm">
            <span className="font-medium text-gray-700">Note to the customer {item.nextStatuses.includes('rejected') ? '(required to reject)' : '(optional)'}</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} className="mt-1 w-full rounded-lg border border-gray-300 p-2 text-sm" placeholder="For example: pickup details, or why it cannot be accepted" />
          </label>
          {item.nextStatuses.includes('refunded') && (
            <label className="block text-sm">
              <span className="font-medium text-gray-700">Refund amount (PKR)</span>
              <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))} className="mt-1 h-10 w-48 rounded-lg border border-gray-300 px-2 block" />
            </label>
          )}
          {error && <p role="alert" className="flex items-center gap-2 text-sm text-red-700"><AlertCircle className="w-4 h-4" aria-hidden="true" />{error}</p>}
          <div className="flex flex-wrap gap-2">
            {item.nextStatuses.map((s) => (
              <button key={s} type="button" disabled={Boolean(busy)} onClick={() => decide(s)} className={`px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50 ${ACTION[s][1]}`}>
                {busy === s ? 'Saving…' : ACTION[s][0]}
              </button>
            ))}
          </div>
        </div>
      )}
    </li>
  );
};

const ReturnsManagement = () => {
  const { adminAPI } = useAdminAuth();
  // The context builds a new API object on each render; the first one is enough
  const api = useRef(adminAPI).current;
  const [tab, setTab] = useState('requested');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await api.getReturns(tab ? { status: tab } : {});
      setData(res.data.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load returns.');
    }
  }, [api, tab]);

  useEffect(() => { load(); }, [load]);

  const decide = async (orderId, body) => {
    const res = await api.decideReturn(orderId, body);
    setSaved(res.data.message);
    await load();
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 flex items-center gap-3">
        <div className="p-2.5 bg-rose-50 text-rose-700 rounded-lg"><RotateCcw className="w-6 h-6" aria-hidden="true" /></div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Returns</h1>
          <p className="text-sm text-gray-500">Customers can ask within 30 days of delivery. Each decision emails the customer.</p>
        </div>
      </div>

      <div role="tablist" aria-label="Return status" className="flex flex-wrap gap-2">
        {TABS.map(([value, label]) => (
          <button key={value || 'all'} role="tab" aria-selected={tab === value} type="button" onClick={() => { setTab(value); setSaved(''); }}
            className={`px-3 py-1.5 rounded-full text-sm font-semibold border ${tab === value ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`}>
            {label}{value && data?.counts?.[value] ? ` (${data.counts[value]})` : ''}
          </button>
        ))}
      </div>

      {saved && <p role="status" className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm font-medium text-green-800"><CheckCircle className="w-5 h-5" aria-hidden="true" />{saved}. The customer has been emailed.</p>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!data && !error && <p className="text-gray-500">Loading…</p>}
      {data && data.returns.length === 0 && <p className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-500">No returns here.</p>}
      {data && data.returns.length > 0 && (
        <ul className="space-y-3">{data.returns.map((item) => <ReturnRow key={`${item.orderId}-${item.status}`} item={item} onDecide={decide} />)}</ul>
      )}
    </div>
  );
};

export default ReturnsManagement;
