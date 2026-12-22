import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Banknote, CheckCircle, AlertCircle } from 'lucide-react';
import API from '../../api';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { useSiteSettings } from '../../contexts/SiteSettingsContext';

const Switch = ({ id, checked, onChange, title, text }) => (
  <label htmlFor={id} className="flex items-start gap-3 cursor-pointer">
    <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-5 w-5 accent-emerald-700" />
    <span>
      <span className="block font-semibold text-gray-900">{title}</span>
      <span className="block text-sm text-gray-600">{text}</span>
    </span>
  </label>
);

/**
 * Admin control for the payment methods customers can choose at checkout:
 * advance payment and cash on delivery (with an optional order limit).
 * At least one must stay on. The server enforces all of it.
 */
const CheckoutSettingsCard = () => {
  const { adminAPI } = useAdminAuth();
  // The context builds a new API object on each render; the first one is enough
  const api = useRef(adminAPI).current;
  const { checkout, setCheckout } = useSiteSettings();
  const [advance, setAdvance] = useState(true);
  const [cod, setCod] = useState(false);
  const [limit, setLimit] = useState('');
  const [activeAccounts, setActiveAccounts] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  // Always start from what the server has saved, not a cached copy
  useEffect(() => {
    let live = true;
    api.getSiteSettings()
      .then((res) => {
        const saved = res.data?.data?.checkout;
        if (!live || !saved) return;
        setAdvance(saved.advancePayment?.enabled !== false);
        setCod(Boolean(saved.cashOnDelivery?.enabled));
        setLimit(saved.cashOnDelivery?.maxOrderTotal ? String(saved.cashOnDelivery.maxOrderTotal) : '');
      })
      .catch(() => live && setFeedback({ type: 'error', message: 'Could not load the current checkout settings.' }));
    API.get('/payment-accounts/active')
      .then((res) => live && setActiveAccounts((res.data?.data || []).length))
      .catch(() => {});
    return () => { live = false; };
  }, [api]);

  const limitNumber = limit.trim() === '' ? 0 : Number(limit);
  const limitInvalid = !Number.isInteger(limitNumber) || limitNumber < 0;
  const noneOn = !advance && !cod;
  const changed = !checkout
    || (checkout.advancePayment?.enabled !== false) !== advance
    || Boolean(checkout.cashOnDelivery?.enabled) !== cod
    || (checkout.cashOnDelivery?.maxOrderTotal || 0) !== limitNumber;

  const save = async (e) => {
    e.preventDefault();
    if (limitInvalid || noneOn) return;
    setSaving(true);
    setFeedback({ type: '', message: '' });
    try {
      const res = await api.updateCheckoutSettings({ advancePayment: { enabled: advance }, cashOnDelivery: { enabled: cod, maxOrderTotal: limitNumber } });
      setCheckout(res.data.data.checkout);
      setFeedback({ type: 'success', message: 'Checkout settings saved. Shoppers see the change straight away.' });
    } catch (err) {
      setFeedback({ type: 'error', message: err.response?.data?.message || 'Could not save checkout settings.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-5">
      <div className="flex items-center space-x-3">
        <div className="p-2.5 bg-emerald-50 text-emerald-700 rounded-lg"><Banknote className="w-6 h-6" aria-hidden="true" /></div>
        <div>
          <h2 className="text-lg font-bold text-gray-900">Checkout: payment methods</h2>
          <p className="text-sm text-gray-500">Choose how customers can pay. When both are on, customers pick one at checkout.</p>
        </div>
      </div>

      <div className="space-y-3">
        <Switch id="pay-advance" checked={advance} onChange={setAdvance} title="Advance payment"
          text="Customers pay by bank transfer, EasyPaisa or JazzCash before dispatch and upload the receipt." />
        {advance && activeAccounts === 0 && (
          <p role="alert" className="ml-8 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            No payment account is active, so customers have nowhere to pay.{' '}
            <Link to="/admin/payment-accounts" className="font-semibold underline">Add or activate an account</Link>, or use cash on delivery.
          </p>
        )}
        {advance && activeAccounts > 0 && (
          <p className="ml-8 text-xs text-gray-500">{activeAccounts} active payment account{activeAccounts === 1 ? '' : 's'} shown to customers.</p>
        )}
      </div>

      <div className="space-y-3">
        <Switch id="pay-cod" checked={cod} onChange={setCod} title="Cash on delivery"
          text="Customers pay the courier when the order arrives. No receipt is needed. Addresses in Pakistan only." />
        <div className="ml-8">
          <label htmlFor="cod-limit" className="block text-sm font-semibold text-gray-900">Largest order total for cash on delivery (PKR)</label>
          <input
            id="cod-limit"
            inputMode="numeric"
            value={limit}
            onChange={(e) => setLimit(e.target.value.replace(/[^\d]/g, ''))}
            disabled={!cod}
            placeholder="No limit"
            aria-describedby="cod-limit-note"
            aria-invalid={limitInvalid || undefined}
            className="mt-1.5 h-11 w-full max-w-xs rounded-lg border border-gray-300 px-3 disabled:bg-gray-100"
          />
          <p id="cod-limit-note" className="mt-1 text-xs text-gray-500">Leave empty for no limit. Larger orders must be paid in advance.</p>
        </div>
      </div>

      {noneOn && (
        <p role="alert" className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
          <AlertCircle className="w-5 h-5" aria-hidden="true" /> Keep at least one payment method on, or customers cannot order.
        </p>
      )}

      {feedback.message && (
        <p role={feedback.type === 'error' ? 'alert' : 'status'} className={`flex items-center gap-2 rounded-lg border p-3 text-sm font-medium ${feedback.type === 'success' ? 'bg-green-50 text-green-800 border-green-200' : 'bg-red-50 text-red-800 border-red-200'}`}>
          {feedback.type === 'success' ? <CheckCircle className="w-5 h-5" aria-hidden="true" /> : <AlertCircle className="w-5 h-5" aria-hidden="true" />}
          {feedback.message}
        </p>
      )}

      <button type="submit" disabled={saving || !changed || limitInvalid || noneOn} className="px-4 py-2 text-sm font-semibold rounded-lg text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed">
        {saving ? 'Saving…' : 'Save checkout settings'}
      </button>
    </form>
  );
};

export default CheckoutSettingsCard;
