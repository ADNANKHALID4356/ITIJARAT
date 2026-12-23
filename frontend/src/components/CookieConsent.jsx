import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

/** Lets other parts of the page (the footer) open the choice again. */
export const OPEN_COOKIE_SETTINGS = 'open-cookie-settings';

/**
 * Cookie choice for analytics and ads (Google Tag Manager, Meta Pixel).
 * Nothing is loaded until "Accept"; see the loader in index.html (window.itConsent).
 * Cart, sign-in and saved items use storage the shop needs to work, so they are not asked about.
 */
const CookieConsent = () => {
  const consent = typeof window !== 'undefined' ? window.itConsent : null;
  const [open, setOpen] = useState(() => Boolean(consent && !consent.get()));

  useEffect(() => {
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_COOKIE_SETTINGS, reopen);
    return () => window.removeEventListener(OPEN_COOKIE_SETTINGS, reopen);
  }, []);

  if (!open || !consent) return null;
  const choose = (accept) => {
    if (accept) consent.grant(); else consent.deny();
    setOpen(false);
  };
  const button = 'min-h-11 flex-1 rounded-lg px-5 text-sm font-semibold sm:flex-none';

  return (
    <section aria-label="Cookie choice" className="cookie-consent fixed inset-x-3 z-[46] mx-auto max-w-3xl rounded-2xl border border-[#E8DED8] bg-white p-4 shadow-[0_8px_30px_rgb(53_10_27/0.18)] sm:p-5 print:hidden">
      <p className="text-sm text-[#4B4143]">
        We would like to use cookies to understand how the shop is used and to show you relevant ads. Your cart, sign-in and saved items work either way.{' '}
        <Link to="/privacy" className="font-semibold text-[#5B1830] underline underline-offset-2">Privacy policy</Link>
      </p>
      <div className="mt-3 flex gap-2 sm:justify-end">
        <button type="button" onClick={() => choose(false)} className={`${button} border border-[#5B1830] text-[#5B1830] hover:bg-[#F4E9ED]`}>Decline</button>
        <button type="button" onClick={() => choose(true)} className={`${button} bg-[#5B1830] text-white hover:bg-[#350A1B]`}>Accept</button>
      </div>
    </section>
  );
};

export default CookieConsent;
