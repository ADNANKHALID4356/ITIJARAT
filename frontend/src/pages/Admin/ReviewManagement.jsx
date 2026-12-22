import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Check, EyeOff, Trash2 } from 'lucide-react';
import { toast } from 'react-toastify';
import API from '../../api';
import LazyImage from '../../components/LazyImage';
import StarRating from '../../components/StarRating';

const TABS = [
  { id: 'pending', label: 'Waiting for approval', empty: 'Nothing waiting. New reviews will appear here.' },
  { id: 'approved', label: 'Published', empty: 'No published reviews yet.' },
  { id: 'hidden', label: 'Hidden', empty: 'No hidden reviews.' }
];
const btn = 'inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium disabled:opacity-50';

/** Admin decides which customer reviews are visible in the shop. */
const ReviewManagement = () => {
  const [status, setStatus] = useState('pending');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data: res } = await API.get('/reviews/admin', { params: { status, page } });
      if (page > res.pages) return setPage(res.pages); // last item of the last page was moved
      setData(res);
      setFailed(false);
    } catch (err) {
      setFailed(true);
      toast.error(err.response?.data?.message || 'Could not load reviews');
    }
  }, [status, page]);

  useEffect(() => { load(); }, [load]);

  const act = async (review, request, message) => {
    setBusyId(review._id);
    try {
      await request();
      toast.success(message);
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update the review');
    } finally {
      setBusyId(null);
    }
  };
  const move = (r, next, message) => act(r, () => API.put(`/reviews/admin/${r._id}`, { status: next }), message);
  const remove = (r) => {
    if (window.confirm('Delete this review permanently? The customer will be able to write a new one.')) {
      act(r, () => API.delete(`/reviews/admin/${r._id}`), 'Review deleted');
    }
  };

  const reviews = data?.reviews || [];
  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-gray-900">Customer Reviews</h1>
      <p className="mt-1 text-sm text-gray-600">Customers only see a review after you publish it. You can hide it again at any time.</p>

      <div className="mt-5 flex gap-6 overflow-x-auto border-b border-gray-200" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={status === t.id}
            onClick={() => { if (t.id !== status) { setData(null); setPage(1); setStatus(t.id); } }}
            className={`whitespace-nowrap border-b-2 px-1 py-3 text-sm font-medium ${status === t.id ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-600 hover:text-gray-900'}`}>
            {t.label}{data && ` (${data.counts[t.id]})`}
          </button>
        ))}
      </div>

      {failed && !data ? (
        <button type="button" onClick={load} className={`${btn} mt-6 border-gray-300 bg-white`}>Try again</button>
      ) : !data ? (
        <div className="mt-6 h-32 animate-pulse rounded-lg bg-gray-200" />
      ) : reviews.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-gray-300 p-10 text-center text-sm text-gray-600">{TABS.find((t) => t.id === status).empty}</p>
      ) : (
        <ul className="mt-6 space-y-4">
          {reviews.map((r) => (
            <li key={r._id} className="rounded-lg border border-gray-200 bg-white p-5">
              <div className="flex items-center gap-3">
                {r.product && <LazyImage src={r.product.image} alt="" className="h-12 w-12 rounded object-cover" />}
                {r.product
                  ? <Link to={`/product/${r.product.slug || r.product._id}`} target="_blank" className="text-sm font-semibold text-blue-700 hover:underline">{r.product.title}</Link>
                  : <span className="text-sm text-gray-500">Product no longer exists</span>}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <StarRating value={r.rating} size={16} showValue />
                {r.verifiedPurchase
                  ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-700"><BadgeCheck className="h-4 w-4" /> Verified purchase</span>
                  : <span className="text-xs text-gray-500">No delivered order found</span>}
              </div>
              {r.title && <p className="mt-2 break-words font-semibold text-gray-900">{r.title}</p>}
              <p className="mt-1 whitespace-pre-line break-words text-sm text-gray-700">{r.comment}</p>
              <p className="mt-2 text-xs text-gray-500">Shown as “{r.authorName}” · {r.user?.email || 'account deleted'} · {new Date(r.createdAt).toLocaleDateString('en-GB')}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {r.status !== 'approved' && (
                  <button type="button" disabled={busyId === r._id} onClick={() => move(r, 'approved', 'Review published')} className={`${btn} border-green-700 bg-green-700 text-white hover:bg-green-800`}><Check className="h-4 w-4" /> Publish</button>
                )}
                {r.status !== 'hidden' && (
                  <button type="button" disabled={busyId === r._id} onClick={() => move(r, 'hidden', 'Review hidden')} className={`${btn} border-gray-300 bg-white text-gray-700 hover:bg-gray-50`}><EyeOff className="h-4 w-4" /> Hide</button>
                )}
                <button type="button" disabled={busyId === r._id} onClick={() => remove(r)} className={`${btn} border-red-200 bg-white text-red-700 hover:bg-red-50`}><Trash2 className="h-4 w-4" /> Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {data?.pages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-4 text-sm">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className={`${btn} border-gray-300 bg-white`}>Previous</button>
          <span>Page {page} of {data.pages}</span>
          <button type="button" disabled={page >= data.pages} onClick={() => setPage(page + 1)} className={`${btn} border-gray-300 bg-white`}>Next</button>
        </div>
      )}
    </div>
  );
};

export default ReviewManagement;
