import React, { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, FileText, ShieldCheck } from 'lucide-react';
import API from '../../api';
import { orderAccessHeaders } from '../../utils/orderAccess';

/**
 * The customer's payment receipt for an order. Receipts are private, so the file
 * is fetched with the viewer's login (or order key) and shown from memory.
 * Admins also get the "Confirm payment" action here.
 */
const PaymentReceipt = ({ order, isAdmin = false, onVerified }) => {
  const id = order?._id;
  const [file, setFile] = useState(null); // { url, type }
  const [state, setState] = useState('loading'); // loading | ready | error
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [confirmedNow, setConfirmedNow] = useState(false);
  const verified = confirmedNow || Boolean(order?.paymentVerified) || ['verified', 'completed'].includes(order?.paymentStatus);

  useEffect(() => {
    if (!id) return undefined;
    let url;
    let cancelled = false;
    setState('loading');
    API.get(`/orders/${id}/receipt`, { responseType: 'blob', headers: orderAccessHeaders(order.orderNumber) })
      .then(({ data }) => {
        if (cancelled) return;
        url = URL.createObjectURL(data);
        setFile({ url, type: data.type });
        setState('ready');
      })
      .catch(() => { if (!cancelled) setState('error'); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [id, order?.orderNumber]);

  const verify = async () => {
    setVerifying(true);
    setVerifyError('');
    try {
      await API.post(`/orders/${id}/verify-payment`);
      setConfirmedNow(true); // the server accepted it; show it at once
      onVerified?.();
    } catch (err) {
      setVerifyError(err.response?.data?.message || 'Could not confirm the payment. Try again.');
    } finally {
      setVerifying(false);
    }
  };

  const isPdf = file?.type === 'application/pdf';

  return (
    <section className="rounded-lg bg-white p-6 shadow" aria-labelledby="receipt-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="receipt-title" className="text-lg font-medium text-gray-900">Payment receipt</h3>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${verified ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>
          {verified ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
          {verified ? 'Payment confirmed' : 'Waiting for payment check'}
        </span>
      </div>

      <div className="mt-4">
        {state === 'loading' && <div className="h-48 animate-pulse rounded-lg bg-gray-100" role="status" aria-label="Loading receipt" />}
        {state === 'error' && <p className="text-sm text-gray-600">The receipt could not be loaded.</p>}
        {state === 'ready' && (isPdf ? (
          <a href={file.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 font-semibold text-[#5B1830] underline">
            <FileText className="h-5 w-5" aria-hidden="true" /> Open receipt (PDF)
          </a>
        ) : (
          <>
            <a href={file.url} target="_blank" rel="noopener noreferrer" title="Open full size">
              <img src={file.url} alt="Payment receipt uploaded by the customer" className="max-h-96 max-w-full rounded-lg border border-gray-200" />
            </a>
            <a href={file.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm text-[#5B1830] underline">
              Open full size <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </>
        ))}
      </div>

      {isAdmin && !verified && order?.paymentMethod === 'advance_payment' && (
        <div className="mt-5 border-t border-gray-100 pt-4">
          <p className="text-sm text-gray-600">Check that the amount and reference match a payment in your account before confirming.</p>
          {verifyError && <p role="alert" className="mt-2 text-sm text-red-700">{verifyError}</p>}
          <button type="button" onClick={verify} disabled={verifying}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1C6E49] px-5 font-semibold text-white hover:bg-[#155438] disabled:opacity-60">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {verifying ? 'Confirming…' : 'Confirm payment received'}
          </button>
        </div>
      )}
    </section>
  );
};

export default PaymentReceipt;
