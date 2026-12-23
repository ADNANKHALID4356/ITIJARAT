import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BadgeCheck, Star } from 'lucide-react';
import API from '../api';
import { useAuth } from '../contexts/AuthContext';
import StarRating from './StarRating';

const WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
const EMPTY = { rating: 0, title: '', comment: '' };
const COMMENT_MIN = 10;
const field = 'mt-1 w-full rounded-md border border-[#CFC2BA] bg-white px-3 py-2 text-sm text-[#241A1D] focus:border-[#5B1830] focus:outline-none focus:ring-1 focus:ring-[#5B1830]';
const primary = 'rounded-md bg-[#5B1830] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#350A1B] disabled:cursor-not-allowed disabled:opacity-50';
const formatDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

const StarInput = ({ value, onChange }) => (
  <fieldset>
    <legend className="text-sm font-medium text-[#241A1D]">Your rating</legend>
    <div className="mt-1 flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n} className="cursor-pointer rounded p-1 focus-within:ring-2 focus-within:ring-[#C49A6C]">
          <input type="radio" name="review-rating" value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" aria-label={`${n} star${n > 1 ? 's' : ''}, ${WORDS[n]}`} />
          <Star className={`h-7 w-7 ${n <= value ? 'fill-[#C98A1B] text-[#C98A1B]' : 'text-[#BFB0A7]'}`} strokeWidth={1.5} aria-hidden="true" />
        </label>
      ))}
      <span className="ml-2 text-sm text-[#6B6163]">{WORDS[value]}</span>
    </div>
  </fieldset>
);

/** Rating summary, approved reviews and the customer's own review form. */
const ProductReviews = ({ productId }) => {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  const [data, setData] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [sort, setSort] = useState('newest');
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [mine, setMine] = useState(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const requestRef = useRef(0);

  const load = useCallback(async (page = 1) => {
    const request = ++requestRef.current; // ignore answers to an older sort or product
    try {
      const { data: res } = await API.get(`/reviews/product/${productId}`, { params: { page, sort } });
      if (request !== requestRef.current) return;
      setData(res);
      setReviews((prev) => (page === 1 ? res.reviews : [...prev, ...res.reviews]));
      setFailed(false);
    } catch {
      if (request === requestRef.current) setFailed(true);
    }
  }, [productId, sort]);

  useEffect(() => { load(1); }, [load]);

  useEffect(() => {
    let live = true;
    setMine(null); setEditing(false); setForm(EMPTY); setNotice(null);
    if (isAuthenticated) {
      API.get(`/reviews/product/${productId}/mine`)
        .then(({ data: res }) => { if (live) setMine(res.review); })
        .catch(() => {});
    }
    return () => { live = false; };
  }, [productId, isAuthenticated]);

  const openForm = () => {
    setForm(mine ? { rating: mine.rating, title: mine.title || '', comment: mine.comment } : EMPTY);
    setNotice(null);
    setEditing(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (form.rating === 0) return setNotice({ error: true, text: 'Please choose a star rating.' });
    if (form.comment.trim().length < COMMENT_MIN) return setNotice({ error: true, text: `Please write at least ${COMMENT_MIN} characters.` });
    setSaving(true);
    try {
      const { data: res } = await API.put(`/reviews/product/${productId}/mine`, form);
      setMine(res.review);
      setEditing(false);
      setNotice({ text: 'Thank you! Your review will appear here once our team has checked it.' });
      load(1);
    } catch (err) {
      setNotice({ error: true, text: err.response?.data?.message || 'Your review could not be sent. Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!window.confirm('Delete your review?')) return;
    try {
      await API.delete(`/reviews/product/${productId}/mine`);
      setMine(null);
      setNotice({ text: 'Your review was deleted.' });
      load(1);
    } catch {
      setNotice({ error: true, text: 'Your review could not be deleted. Please try again.' });
    }
  };

  const loadMore = async () => {
    setLoadingMore(true);
    await load(data.page + 1);
    setLoadingMore(false);
  };

  const summary = data?.summary;
  const count = summary?.count || 0;

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="mx-4 mb-6 mt-4 scroll-mt-28 rounded-lg lg:mx-auto lg:w-[calc(100%-3rem)] lg:max-w-[1232px] border border-[#E8DED8] bg-white p-5 lg:p-8">
      <h2 id="reviews-title" className="font-display text-2xl font-bold text-[#241A1D]">Customer reviews</h2>

      <div className="mt-5 grid gap-8 lg:grid-cols-[300px_1fr]">
        <div>
          {count > 0 && (
            <>
              <div className="flex items-center gap-3">
                <span className="text-4xl font-bold text-[#241A1D]">{summary.average.toFixed(1)}</span>
                <span>
                  <StarRating value={summary.average} size={20} />
                  <span className="block text-sm text-[#6B6163]">{count} review{count === 1 ? '' : 's'}</span>
                </span>
              </div>
              <ul className="mt-4 space-y-1.5 text-sm text-[#6B6163]">
                {[5, 4, 3, 2, 1].map((n) => (
                  <li key={n} className="flex items-center gap-2">
                    <span className="w-12">{n} star</span>
                    <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#F0E9E4]" aria-hidden="true">
                      <span className="block h-full rounded-full bg-[#C98A1B]" style={{ width: `${(summary.distribution[n] / count) * 100}%` }} />
                    </span>
                    <span className="w-8 text-right">{summary.distribution[n]}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <div className={count > 0 ? 'mt-6 border-t border-[#E8DED8] pt-5' : ''}>
            {!isAuthenticated ? (
              <p className="text-sm text-[#4B4143]">
                <Link to="/login" state={{ from: location }} className="font-semibold text-[#5B1830] underline underline-offset-2">Log in</Link> to write a review.
              </p>
            ) : mine && !editing ? (
              <div className="text-sm text-[#4B4143]">
                <p className="font-semibold text-[#241A1D]">Your review</p>
                <StarRating value={mine.rating} size={16} className="mt-1" />
                <p className="mt-1 whitespace-pre-line break-words">{mine.comment}</p>
                <p className="mt-2 text-xs text-[#6B6163]">
                  {{ pending: 'Waiting to be checked by our team', approved: 'Published', hidden: 'Not published' }[mine.status]}
                </p>
                <button type="button" onClick={openForm} className="mr-4 mt-2 py-1 font-semibold text-[#5B1830] hover:underline">Edit</button>
                <button type="button" onClick={remove} className="mt-2 py-1 font-semibold text-[#B3261E] hover:underline">Delete</button>
              </div>
            ) : !editing && (
              <button type="button" onClick={openForm} className={primary}>Write a review</button>
            )}
          </div>
        </div>

        <div className="min-w-0">
          {notice && (
            <p role={notice.error ? 'alert' : 'status'} className={`mb-4 rounded-md border px-4 py-3 text-sm ${notice.error ? 'border-[#E9B9B5] bg-[#FDF1F0] text-[#8C1D18]' : 'border-[#B7D9C7] bg-[#F0F8F4] text-[#1C5B3D]'}`}>{notice.text}</p>
          )}

          {editing && (
            <form onSubmit={submit} noValidate className="mb-6 space-y-4 rounded-lg border border-[#E8DED8] bg-[#FDFBF9] p-5">
              <StarInput value={form.rating} onChange={(rating) => setForm((f) => ({ ...f, rating }))} />
              <label className="block text-sm font-medium text-[#241A1D]">
                Title <span className="font-normal text-[#6B6163]">(optional)</span>
                <input type="text" maxLength={100} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className={field} />
              </label>
              <label className="block text-sm font-medium text-[#241A1D]">
                Your review
                <textarea rows={4} maxLength={1500} value={form.comment} onChange={(e) => setForm((f) => ({ ...f, comment: e.target.value }))} placeholder="How is the quality? Did it match the photos?" className={field} />
              </label>
              <p className="text-xs text-[#6B6163]">Our team checks every review before it is published. Only your first name and initial are shown.</p>
              <div className="flex gap-3">
                <button type="submit" disabled={saving} className={primary}>{saving ? 'Sending…' : 'Submit review'}</button>
                <button type="button" onClick={() => { setEditing(false); setNotice(null); }} disabled={saving} className="px-3 text-sm font-semibold text-[#5B1830] hover:underline">Cancel</button>
              </div>
            </form>
          )}

          {failed && reviews.length === 0 ? (
            <p className="text-sm text-[#4B4143]">Reviews could not be loaded. <button type="button" onClick={() => load(1)} className="font-semibold text-[#5B1830] underline">Try again</button></p>
          ) : !data ? (
            <div className="h-24 animate-pulse rounded-md bg-[#F5EFEB]" aria-label="Loading reviews" />
          ) : count === 0 ? (
            !editing && <p className="text-sm text-[#4B4143]">No reviews yet. Be the first to share your experience.</p>
          ) : (
            <>
              {count > 1 && (
                <label className="mb-1 flex items-center justify-end gap-2 text-sm text-[#6B6163]">
                  Sort by
                  <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-md border border-[#CFC2BA] bg-white px-2 py-1.5 text-sm text-[#241A1D]">
                    <option value="newest">Newest</option>
                    <option value="highest">Highest rating</option>
                    <option value="lowest">Lowest rating</option>
                  </select>
                </label>
              )}
              <ul className="divide-y divide-[#EDE5DF]">
                {reviews.map((r) => (
                  <li key={r._id} className="py-5 first:pt-2">
                    <StarRating value={r.rating} size={16} />
                    {r.title && <h3 className="mt-1.5 break-words font-body text-base font-semibold text-[#241A1D]">{r.title}</h3>}
                    <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-[#4B4143]">{r.comment}</p>
                    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B6163]">
                      <span className="font-semibold text-[#241A1D]">{r.authorName}</span>
                      <time dateTime={r.createdAt}>{formatDate(r.createdAt)}</time>
                      {r.verifiedPurchase && <span className="inline-flex items-center gap-1 font-semibold text-[#1C6E49]"><BadgeCheck className="h-4 w-4" aria-hidden="true" /> Verified purchase</span>}
                    </p>
                  </li>
                ))}
              </ul>
              {data.page < data.pages && (
                <button type="button" onClick={loadMore} disabled={loadingMore} className="mt-2 rounded-md border border-[#5B1830] px-5 py-2.5 text-sm font-semibold text-[#5B1830] hover:bg-[#F4E9ED] disabled:opacity-50">
                  {loadingMore ? 'Loading…' : 'Show more reviews'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
};

export default ProductReviews;
