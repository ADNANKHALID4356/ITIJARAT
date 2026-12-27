import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import API from '../api';
import { categoryUrl } from '../utils/categoryUrl';
import { PROMISES } from '../utils/promises';
import { useSiteSettings } from '../contexts/SiteSettingsContext';
import { OPEN_COOKIE_SETTINGS } from './CookieConsent';

const MAX_CATEGORIES = 5;
const DEFAULT_LOGO = '/IT Images/ITLOGO2.png';
const COMPANY_LINKS = [
  { label: 'About us', to: '/about' },
  { label: 'Contact us', to: '/contact' },
  { label: 'Track an order', to: '/track-order' },
  { label: 'Returns', to: '/returns' },
  { label: 'Wholesale', to: '/contact-wholeseller' },
  { label: 'Sell with us', to: '/vendor/login' }
];
const SOCIAL_LINKS = [
  { name: 'Facebook', url: 'https://www.facebook.com/internationaltijarat', icon: 'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z' },
  { name: 'Instagram', url: 'https://www.instagram.com/intern_it/', icon: 'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z' },
  { name: 'X', url: 'https://x.com/Intern_Tijarat', icon: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z' },
  { name: 'LinkedIn', url: 'https://www.linkedin.com/company/international-tijarat/', icon: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z' }
];

const link = 'inline-flex min-h-9 items-center text-[#E9DCD5] transition-colors hover:text-white hover:underline hover:underline-offset-4';
const heading = 'text-sm font-semibold text-white';

const LinkColumn = ({ title, links }) => (
  <nav aria-label={title}>
    <p className={heading}>{title}</p>
    <ul className="mt-2 text-sm">
      {links.map(({ label, to }) => <li key={to}><Link to={to} className={link}>{label}</Link></li>)}
    </ul>
  </nav>
);

const Newsletter = () => {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState(null);

  const subscribe = async (e) => {
    e.preventDefault();
    setSending(true);
    setMessage(null);
    try {
      const { data } = await API.post('/newsletter/subscribe', { email: email.trim().toLowerCase() });
      if (!data.success) throw new Error(data.message);
      setMessage({ text: 'Thank you, you are subscribed.' });
      setEmail('');
    } catch (err) {
      setMessage({ error: true, text: err.response?.data?.message || 'We could not subscribe you just now. Please try again.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={subscribe}>
      <label htmlFor="footer-email" className={`block ${heading}`}>New arrivals and offers by email</label>
      <div className="mt-2 flex items-center border-b border-[#A98A80] focus-within:border-white">
        <input
          id="footer-email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Your email address"
          className="h-11 min-w-0 flex-1 bg-transparent text-base text-white placeholder-[#C9B4AB] focus:outline-none"
        />
        <button type="submit" disabled={sending} aria-label="Subscribe" className="flex h-11 w-11 items-center justify-end text-white hover:text-[#E3BE7E] disabled:opacity-50">
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <p role="status" className={`mt-2 min-h-5 text-sm ${message?.error ? 'text-[#FFB4AB]' : 'text-[#A9DDBF]'}`}>{message?.text}</p>
    </form>
  );
};

const Footer = () => {
  const { footerLogoSrc, hasCustomFooterLogo, checkout } = useSiteSettings();
  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => (await API.get('/categories')).data,
    staleTime: 5 * 60 * 1000
  });
  const shopLinks = [
    ...categories.filter((c) => c.isActive !== false && !c.parentCategory).slice(0, MAX_CATEGORIES).map((c) => ({ label: c.name, to: categoryUrl(c.name) })),
    { label: 'All products', to: '/products' }
  ];

  return (
    <footer className="bg-[#350A1B] font-body print:hidden">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <ul className="grid grid-cols-2 gap-x-6 border-b border-white/15 py-6 lg:grid-cols-4" aria-label="Our promises">
          {PROMISES.map(({ icon, title, text, to }) => (
            <li key={to}>
              <Link to={to} className="group flex min-h-14 items-center gap-3 py-2">
                {React.createElement(icon, { className: 'h-6 w-6 shrink-0 text-[#E3BE7E]', strokeWidth: 1.5, 'aria-hidden': true })}
                <span className="text-sm leading-snug"><span className="block font-semibold text-white group-hover:underline group-hover:underline-offset-4">{title}</span><span className="block text-[#D3BFB7]">{text}</span></span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 py-12 lg:grid-cols-[1.3fr_1fr_1fr_1.4fr] lg:gap-x-12">
          <div className="col-span-2 lg:col-span-1">
            <img
              src={footerLogoSrc}
              alt="International Tijarat"
              className={`h-14 w-auto object-contain ${hasCustomFooterLogo ? '' : 'brightness-0 invert'}`}
              onError={(e) => {
                if (e.target.dataset.fallback) { e.target.style.display = 'none'; return; }
                e.target.dataset.fallback = 'true';
                e.target.src = DEFAULT_LOGO;
                e.target.classList.add('brightness-0', 'invert');
              }}
            />
            <address className="mt-3 flex flex-col items-start text-sm not-italic">
              <a href="mailto:support@internationaltijarat.com" className={link}>support@internationaltijarat.com</a>
              <a href="tel:+923005567507" className={link}>+92 300 5567507</a>
            </address>
          </div>

          <LinkColumn title="Shop" links={shopLinks} />
          <LinkColumn title="Company" links={COMPANY_LINKS} />

          <div className="col-span-2 lg:col-span-1">
            <Newsletter />
            <ul className="-ml-3 mt-1 flex">
              {SOCIAL_LINKS.map(({ name, url, icon }) => (
                <li key={name}>
                  <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`${name} (opens in a new tab)`} className="flex h-11 w-11 items-center justify-center text-[#E9DCD5] transition-colors hover:text-white">
                    <svg className="h-[18px] w-[18px]" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-col gap-x-8 gap-y-1 border-t border-white/15 py-5 text-sm text-[#D3BFB7] md:flex-row md:items-center md:justify-between">
          <p>© {new Date().getFullYear()} International Tijarat</p>
          <p>{checkout?.cashOnDelivery?.enabled ? 'EasyPaisa, JazzCash, bank transfer and cash on delivery' : 'EasyPaisa, JazzCash and bank transfer accepted'}</p>
          <p className="flex gap-6">
            <Link to="/privacy" className={link}>Privacy</Link>
            <Link to="/terms" className={link}>Terms</Link>
            <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS))} className={link}>Cookie settings</button>
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
