import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { TrendingUp, CheckCircle, AlertCircle } from 'lucide-react';
import { getApiUrl } from '../../config';

const MAX = 1000000;

/**
 * Admin control for a product's sales count.
 *
 * Customers see one number: units delivered through the website (counted by
 * the server from delivered orders, minus returns) plus the units entered
 * here for sales made elsewhere (shop, phone, marketplaces). Only the second
 * part can be edited; it is saved on its own, separately from the product
 * form, and every change is logged with its reason.
 */
const ProductSalesCard = ({ product, onSaved }) => {
  const auto = product?.autoSalesCount || 0;
  const [manual, setManual] = useState(String(product?.manualSalesCount || 0));
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  useEffect(() => {
    setManual(String(product?.manualSalesCount || 0));
    setReason('');
    setFeedback({ type: '', message: '' });
  }, [product?._id, product?.manualSalesCount]);

  if (!product?._id) return null;

  const value = manual.trim() === '' ? NaN : Number(manual);
  const valid = Number.isInteger(value) && value >= 0 && value <= MAX;
  const changed = valid && value !== (product.manualSalesCount || 0);

  const save = async () => {
    if (!changed || saving) return;
    setSaving(true);
    setFeedback({ type: '', message: '' });
    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const res = await axios.patch(
        `${getApiUrl()}/admin/products/${product._id}/sales`,
        { manualSalesCount: value, reason: reason.trim() },
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      const saved = res.data?.data || {};
      onSaved?.(saved);
      setReason('');
      setFeedback({ type: 'success', message: 'Sales figure saved. The store shows it within a few minutes.' });
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.message || 'Could not save the sales figure. Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-gradient-to-r from-emerald-50 to-teal-50 rounded-xl p-6 border border-emerald-200">
      <div className="flex items-center mb-4">
        <div className="w-8 h-8 bg-emerald-600 rounded-lg flex items-center justify-center mr-3">
          <TrendingUp className="w-4 h-4 text-white" />
        </div>
        <div>
          <h3 className="text-lg font-semibold text-gray-900">Sales count</h3>
          <p className="text-sm text-gray-600">Shown to customers as “N sold” from 5 sales upwards.</p>
        </div>
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
        <div className="bg-white rounded-lg p-3 border border-emerald-100">
          <dt className="text-xs text-gray-500">Delivered through the website</dt>
          <dd className="text-xl font-semibold text-gray-900">{auto.toLocaleString()}</dd>
        </div>
        <div className="bg-white rounded-lg p-3 border border-emerald-100">
          <dt className="text-xs text-gray-500">Sold outside the website</dt>
          <dd className="text-xl font-semibold text-gray-900">{(product.manualSalesCount || 0).toLocaleString()}</dd>
        </div>
        <div className="bg-white rounded-lg p-3 border border-emerald-100">
          <dt className="text-xs text-gray-500">Total shown to customers</dt>
          <dd className="text-xl font-semibold text-gray-900">{(product.salesCount || 0).toLocaleString()}</dd>
        </div>
      </dl>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="manualSalesCount" className="block text-sm font-medium text-gray-700 mb-1">
            Units sold outside the website
          </label>
          <input
            id="manualSalesCount"
            type="number"
            inputMode="numeric"
            min="0"
            max={MAX}
            step="1"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            aria-invalid={!valid}
            className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500 ${valid ? 'border-gray-300' : 'border-red-400'}`}
          />
          {!valid && <p className="mt-1 text-xs text-red-600">Enter a whole number from 0 to 1,000,000.</p>}
        </div>
        <div>
          <label htmlFor="manualSalesReason" className="block text-sm font-medium text-gray-700 mb-1">
            Reason <span className="text-gray-400">(optional, kept in the change log)</span>
          </label>
          <input
            id="manualSalesReason"
            type="text"
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. shop sales, January"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={!changed || saving}
          className="px-4 py-2 bg-emerald-700 text-white rounded-lg font-medium hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? 'Saving…' : 'Save sales figure'}
        </button>
        {feedback.message && (
          <span role="status" className={`flex items-center gap-1 text-sm ${feedback.type === 'error' ? 'text-red-700' : 'text-emerald-800'}`}>
            {feedback.type === 'error' ? <AlertCircle className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
            {feedback.message}
          </span>
        )}
      </div>

      {Array.isArray(product.manualSalesLog) && product.manualSalesLog.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-gray-700">Recent changes ({product.manualSalesLog.length})</summary>
          <ul className="mt-2 space-y-1 text-gray-600">
            {product.manualSalesLog.map((entry, i) => (
              <li key={i}>
                {entry.at ? new Date(entry.at).toLocaleString() : ''}: {entry.from} → {entry.to}
                {entry.reason ? ` (${entry.reason})` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};

export default ProductSalesCard;
