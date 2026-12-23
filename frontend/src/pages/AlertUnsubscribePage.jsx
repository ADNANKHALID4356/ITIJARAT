import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import API from '../api';

/** Stops a product alert from the link in its email. A button, so mail scanners that open links do not unsubscribe. */
const AlertUnsubscribePage = () => {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [state, setState] = useState('idle');

  const stop = async () => {
    setState('busy');
    try {
      await API.post('/product-alerts/unsubscribe', { token });
      setState('done');
    } catch {
      setState('error');
    }
  };

  return (
    <div className="bg-[#FAF7F3] px-4 py-16 font-body">
      <Helmet><title>Product alerts | International Tijarat</title><meta name="robots" content="noindex" /></Helmet>
      <div className="mx-auto max-w-md rounded-2xl border border-[#E8DED8] bg-white p-8 text-center">
        <h1 className="font-display text-2xl font-bold text-[#241A1D]">Product alerts</h1>
        {state === 'done' ? (
          <p role="status" className="mt-3 text-[#4B4143]">Done. You will not get that alert.</p>
        ) : !token ? (
          <p className="mt-3 text-[#4B4143]">This link is incomplete. Please use the link from the email.</p>
        ) : (
          <>
            <p className="mt-3 text-[#4B4143]">Stop the email alert for this product?</p>
            <button type="button" onClick={stop} disabled={state === 'busy'} className="mt-5 min-h-12 rounded-lg bg-[#5B1830] px-8 font-semibold text-white hover:bg-[#350A1B] disabled:opacity-60">
              {state === 'busy' ? 'Stopping…' : 'Stop this alert'}
            </button>
            {state === 'error' && <p role="alert" className="mt-3 text-sm font-medium text-[#B3261E]">Could not do that right now. Please try again in a few minutes.</p>}
          </>
        )}
        <Link to="/" className="mt-6 block font-semibold text-[#5B1830] underline underline-offset-2">Back to the shop</Link>
      </div>
    </div>
  );
};

export default AlertUnsubscribePage;
