import React, { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Building2, ChevronRight, Layers, Recycle, SearchX, Store } from 'lucide-react';
import LazyImage from '../components/LazyImage';
import ProductCard from '../components/home/ProductCard';
import { Highlight } from '../components/SiteSearch';
import { formatPKR } from '../utils/pricing';
import { SEARCH_TYPES, searchUrl, typeLabel, useSiteSearch } from '../utils/siteSearch';

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5';
const IMAGE_SIZES = '(min-width: 1280px) 19vw, (min-width: 1024px) 24vw, (min-width: 640px) 31vw, 46vw';
const TYPE_ICONS = { category: Layers, wholesale: Store, used: Recycle, property: Building2 };
const SORTS = [
  { key: 'best', label: 'Best match' },
  { key: 'price-asc', label: 'Price: low to high' },
  { key: 'price-desc', label: 'Price: high to low' },
  { key: 'rating', label: 'Top rated' }
];
const SUGGESTED = ['Watches', 'Jewellery', 'Fragrances', 'Home Décor', 'Marble'];

/** A category, wholesale supplier, used item or property in the results. */
const ListingRow = ({ item, query }) => (
  <Link to={item.url} className="flex items-center gap-4 rounded-xl border border-[#E8DED8] bg-white p-3 transition hover:border-[#5B1830] hover:shadow-sm">
    {item.image ? (
      <LazyImage src={item.image} alt="" width={80} height={80} className="h-20 w-20 shrink-0 rounded-lg object-cover" enableModernFormats={false} />
    ) : (
      <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-[#F7EFEA] text-[#5B1830]" aria-hidden="true">
        {React.createElement(TYPE_ICONS[item.type] || Layers, { className: 'h-7 w-7' })}
      </span>
    )}
    <span className="min-w-0 flex-1">
      <span className={`ss-type ss-type--${item.type}`}>{typeLabel(item.type)}</span>
      <span className="mt-1 block truncate font-semibold text-[#241A1D]"><Highlight text={item.title} query={query} /></span>
      {item.subtitle && <span className="block truncate text-sm text-[#6B6163]">{item.subtitle}</span>}
    </span>
    {item.price > 0 && <span className="shrink-0 font-bold text-[#241A1D]">{formatPKR(item.price)}</span>}
    <ChevronRight className="h-5 w-5 shrink-0 text-[#8A7F80]" aria-hidden="true" />
  </Link>
);

const sortResults = (items, sort) => {
  if (sort === 'best') return items;
  const list = [...items];
  if (sort === 'price-asc') list.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  if (sort === 'price-desc') list.sort((a, b) => (b.price ?? -1) - (a.price ?? -1));
  if (sort === 'rating') list.sort((a, b) => (b.rating || 0) - (a.rating || 0) || (b.reviewCount || 0) - (a.reviewCount || 0));
  return list;
};

/** /search?q=…&type=…&sort=…: every match, ranked, with a tab per type. */
const SearchPage = () => {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') || '').trim();
  const type = SEARCH_TYPES.some((t) => t.key === params.get('type')) ? params.get('type') : 'all';
  const sort = SORTS.some((s) => s.key === params.get('sort')) ? params.get('sort') : 'best';
  const { data, isPending, isError, isFetching, refetch } = useSiteSearch(q, { type, limit: 60 });

  const counts = data?.counts;
  const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0;
  const results = useMemo(() => sortResults(data?.results || [], sort), [data, sort]);
  const products = results.filter((r) => r.type === 'product');
  const listings = results.filter((r) => r.type !== 'product');
  const shown = type === 'all' ? total : counts?.[type] || 0;

  const setParam = (key, value, reset) => {
    const next = new URLSearchParams(params);
    if (value && value !== reset) next.set(key, value); else next.delete(key);
    setParams(next);
  };

  const title = q ? `“${q}”` : 'Search';
  const tooShort = q.length < 2;

  return (
    <div className="min-h-screen bg-[#FAF7F3] font-body">
      <Helmet>
        <title>{q ? `${q} | Search | International Tijarat` : 'Search | International Tijarat'}</title>
        <meta name="robots" content="noindex, follow" />
      </Helmet>

      <main className="mx-auto max-w-[1500px] px-3 pb-14 pt-4 sm:px-5">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm text-[#6B6163]">
          <Link to="/" className="hover:text-[#5B1830] hover:underline">Home</Link>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
          <span aria-current="page" className="text-[#241A1D]">Search</span>
        </nav>

        <header className="mt-3">
          <h1 className="font-display text-2xl font-bold text-[#241A1D] sm:text-3xl">
            {q ? <>Results for {title}</> : 'Search International Tijarat'}
          </h1>
          <p className="mt-1 text-[#6B6163]" role="status" aria-live="polite">
            {tooShort ? 'Type at least two letters in the search bar above.'
              : isPending ? 'Searching…'
              : isError ? ''
              : `${shown} ${shown === 1 ? 'match' : 'matches'}${type !== 'all' ? ` in ${SEARCH_TYPES.find((t) => t.key === type).label.toLowerCase()}` : ''}`}
          </p>
        </header>

        {!tooShort && counts && total > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#E8DED8]">
            <div role="tablist" aria-label="Result types" className="-mb-px flex gap-1 overflow-x-auto">
              {[{ key: 'all', label: 'All', count: total }, ...SEARCH_TYPES.map((t) => ({ ...t, count: counts[t.key] }))]
                .filter((t) => t.key === 'all' || t.count > 0 || t.key === type)
                .map((t) => (
                  <button key={t.key} type="button" role="tab" aria-selected={type === t.key}
                    onClick={() => setParam('type', t.key, 'all')}
                    className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition ${type === t.key ? 'border-[#5B1830] text-[#5B1830]' : 'border-transparent text-[#6B6163] hover:text-[#241A1D]'}`}>
                    {t.label} <span className="font-normal text-[#8A7F80]">{t.count}</span>
                  </button>
                ))}
            </div>
            <label className="mb-2 flex items-center gap-2 text-sm text-[#6B6163]">
              Sort
              <select value={sort} onChange={(e) => setParam('sort', e.target.value, 'best')}
                className="rounded-md border border-[#E8DED8] bg-white px-2 py-1.5 text-sm text-[#241A1D] focus:border-[#5B1830] focus:outline-none">
                {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </label>
          </div>
        )}

        {isError && (
          <div className="mt-8 rounded-xl border border-[#E8DED8] bg-white p-6 text-center">
            <p className="text-[#241A1D]">Search is unavailable right now.</p>
            <button type="button" onClick={() => refetch()} className="mt-3 rounded-md bg-[#5B1830] px-4 py-2 text-sm font-semibold text-white hover:bg-[#350A1B]">Try again</button>
          </div>
        )}

        {!tooShort && isPending && (
          <div className={`mt-6 ${GRID}`} aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-[#EFE6E0]" />)}
          </div>
        )}

        {!tooShort && data && total === 0 && (
          <div className="mt-8 rounded-xl border border-[#E8DED8] bg-white px-6 py-10 text-center">
            <SearchX className="mx-auto h-10 w-10 text-[#8A7F80]" aria-hidden="true" />
            <p className="mt-3 text-lg font-semibold text-[#241A1D]">No matches for {title}</p>
            <p className="mt-1 text-[#6B6163]">Check the spelling or try a shorter, more general word.</p>
          </div>
        )}

        {(tooShort || (data && total === 0)) && (
          <section className="mt-8" aria-labelledby="try-heading">
            <h2 id="try-heading" className="text-sm font-semibold uppercase tracking-wide text-[#6B6163]">Popular searches</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {SUGGESTED.map((s) => (
                <Link key={s} to={searchUrl(s)} className="rounded-full border border-[#E8DED8] bg-white px-4 py-2 text-sm text-[#3F3437] hover:border-[#5B1830] hover:text-[#5B1830]">{s}</Link>
              ))}
            </div>
            <p className="mt-6 text-sm text-[#6B6163]">
              Or browse <Link to="/categories" className="font-semibold text-[#5B1830] hover:underline">all categories</Link>,{' '}
              <Link to="/used-products" className="font-semibold text-[#5B1830] hover:underline">used items</Link>,{' '}
              <Link to="/properties" className="font-semibold text-[#5B1830] hover:underline">property</Link> and{' '}
              <Link to="/contact-wholeseller" className="font-semibold text-[#5B1830] hover:underline">wholesale suppliers</Link>.
            </p>
          </section>
        )}

        {!tooShort && data && total > 0 && (
          <div className={`mt-5 space-y-8 transition-opacity ${isFetching ? 'opacity-60' : ''}`}>
            {/* Categories, suppliers, used items and property first when they are the best answer */}
            {listings.length > 0 && (type !== 'all' || !products.length || listings.some((l) => results.indexOf(l) < 3)) && (
              <section aria-label="Listings" className="grid gap-3 lg:grid-cols-2">
                {listings.map((item) => <ListingRow key={`${item.type}-${item.id}`} item={item} query={q} />)}
              </section>
            )}
            {products.length > 0 && (
              <section aria-label="Products">
                {type === 'all' && listings.length > 0 && <h2 className="mb-3 font-display text-xl font-bold text-[#241A1D]">Products</h2>}
                <div className={GRID}>
                  {products.map((p) => <ProductCard key={p.id} product={p} sizes={IMAGE_SIZES} />)}
                </div>
              </section>
            )}
            {listings.length > 0 && type === 'all' && products.length > 0 && !listings.some((l) => results.indexOf(l) < 3) && (
              <section aria-labelledby="more-heading">
                <h2 id="more-heading" className="mb-3 font-display text-xl font-bold text-[#241A1D]">Also matching</h2>
                <div className="grid gap-3 lg:grid-cols-2">
                  {listings.map((item) => <ListingRow key={`${item.type}-${item.id}`} item={item} query={q} />)}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default SearchPage;
