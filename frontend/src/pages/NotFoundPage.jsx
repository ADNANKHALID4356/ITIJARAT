import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Search } from 'lucide-react';
import { searchUrl } from '../utils/siteSearch';

const LINKS = [
  ['/products', 'All products'],
  ['/categories', 'Categories'],
  ['/best-sellers', 'Best sellers'],
  ['/track-order', 'Track an order'],
  ['/contact', 'Contact us']
];

/** Shown for any address that is not a page. Kept out of search results. */
const NotFoundPage = () => {
  const navigate = useNavigate();
  const [q, setQ] = useState('');

  return (
    <div className="min-h-screen bg-[#FAF7F3] font-body">
      <Helmet>
        <title>Page not found | International Tijarat</title>
        <meta name="robots" content="noindex, follow" />
      </Helmet>
      <main className="mx-auto max-w-xl px-4 py-16 text-center sm:py-24">
        <p className="text-sm font-semibold uppercase tracking-widest text-[#B97855]">Error 404</p>
        <h1 className="mt-2 font-display text-3xl font-bold text-[#241A1D] sm:text-4xl">We can't find that page</h1>
        <p className="mt-3 text-[#6B6163]">The link may be old or mistyped. Search for what you need, or start from one of the pages below.</p>

        <form role="search" className="mx-auto mt-8 flex max-w-md overflow-hidden rounded-lg border border-[#D8C9C0] bg-white focus-within:border-[#5B1830]"
          onSubmit={(e) => { e.preventDefault(); if (q.trim()) navigate(searchUrl(q)); }}>
          <label htmlFor="nf-search" className="sr-only">Search the store</label>
          <input id="nf-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products & more"
            className="min-w-0 flex-1 px-4 py-3 text-base focus:outline-none" />
          <button type="submit" className="flex w-14 items-center justify-center bg-[#5B1830] text-white hover:bg-[#350A1B]" aria-label="Search">
            <Search className="h-5 w-5" aria-hidden="true" />
          </button>
        </form>

        <nav aria-label="Popular pages" className="mt-8 flex flex-wrap justify-center gap-2">
          {LINKS.map(([to, label]) => (
            <Link key={to} to={to} className="rounded-full border border-[#E8DED8] bg-white px-4 py-2 text-sm font-semibold text-[#3F3437] hover:border-[#5B1830] hover:text-[#5B1830]">{label}</Link>
          ))}
        </nav>
        <Link to="/" className="mt-10 inline-flex min-h-12 items-center rounded-lg bg-[#5B1830] px-8 font-semibold text-white hover:bg-[#350A1B]">Go to the homepage</Link>
      </main>
    </div>
  );
};

export default NotFoundPage;
