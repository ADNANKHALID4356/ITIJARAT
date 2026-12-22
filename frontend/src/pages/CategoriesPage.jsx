import React from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { useQuery } from '@tanstack/react-query';
import { Building2, ChevronRight, Handshake, LayoutGrid, Recycle, Trophy } from 'lucide-react';
import API from '../api';
import LazyImage from '../components/LazyImage';
import { categoryUrl } from '../components/home/HomeSections';
import { generateCanonicalUrl } from '../utils/seoHelpers';

const SHORTCUTS = [
  { icon: LayoutGrid, title: 'All products', to: '/products' },
  { icon: Trophy, title: 'Best sellers', to: '/best-sellers' }
];
const SERVICES = [
  { icon: Recycle, title: 'Used products', text: 'Buy or sell second-hand items', to: '/used-products' },
  { icon: Building2, title: 'Property', text: 'Houses, plots and shops for sale', to: '/properties' },
  { icon: Handshake, title: 'Wholesale dealership', text: 'Bulk prices for shops and dealers', to: '/contact-wholeseller' }
];
const idOf = (ref) => String(ref?._id || ref || '');
const heading = 'font-body text-base font-bold text-[#241A1D]';
const card = 'rounded-2xl border border-[#E8DED8] bg-white';

/** Uses the homepage picture, or a product photo when a category has none. */
const CategoryPicture = ({ category, picture }) => {
  const { data: product } = useQuery({
    queryKey: ['category-photo', category.name],
    queryFn: async () => {
      const { data } = await API.get('/products', { params: { category: category.name, limit: 1 } });
      return data.products?.[0] || null;
    },
    enabled: !picture,
    staleTime: 10 * 60 * 1000
  });
  const src = picture?.imageUrl || product?.image;
  if (!src) return <span className="flex h-full items-center justify-center text-[#B9A79C]"><LayoutGrid className="h-9 w-9" strokeWidth={1.2} aria-hidden="true" /></span>;
  return <LazyImage src={src} optimizedImage={picture?.optimizedMainImage || product?.optimizedImage} alt="" sizes="(min-width: 768px) 24vw, 46vw" className="h-full w-full object-cover" />;
};

const CategoriesPage = () => {
  const { data: categories = [], isPending, isError, refetch } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => (await API.get('/categories')).data,
    staleTime: 5 * 60 * 1000
  });
  const { data: home } = useQuery({
    queryKey: ['homepage-all'],
    queryFn: async () => (await API.get('/homepage/all-data')).data,
    staleTime: 30 * 1000
  });
  const pictures = new Map((home?.categories || []).map((c) => [c.name, c]));
  const main = categories.filter((c) => !c.parentCategory);

  return (
    <main className="min-h-screen bg-[#FAF7F3] px-3 pb-10 pt-5 font-body sm:px-6">
      <Helmet>
        <title>Categories | International Tijarat</title>
        <meta name="description" content="Browse every product category at International Tijarat, plus used products, property and wholesale." />
        <link rel="canonical" href={generateCanonicalUrl('/categories')} />
      </Helmet>
      <div className="mx-auto max-w-5xl">
        <h1 className="font-display text-3xl font-bold text-[#241A1D]">Categories</h1>

        <div className="mt-4 grid grid-cols-2 gap-3">
          {SHORTCUTS.map(({ icon, title, to }) => (
            <Link key={to} to={to} className="flex min-h-13 items-center gap-2.5 rounded-xl bg-[#5B1830] px-4 text-sm font-semibold text-white hover:bg-[#350A1B]">
              {React.createElement(icon, { className: 'h-5 w-5 text-[#E3BE7E]', strokeWidth: 1.7, 'aria-hidden': true })} {title}
            </Link>
          ))}
        </div>

        <h2 className={`mt-7 ${heading}`}>Shop by category</h2>
        {isError ? (
          <div className="py-8 text-center" role="alert">
            <p>We could not load the categories just now.</p>
            <button type="button" onClick={() => refetch()} className="mt-3 min-h-11 rounded-lg bg-[#5B1830] px-6 font-semibold text-white">Try again</button>
          </div>
        ) : (
          <ul className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            {isPending && Array.from({ length: 6 }, (_, i) => <li key={i} className="aspect-[4/5] animate-pulse rounded-2xl bg-[#EFE7E1]" />)}
            {main.map((c) => {
              const subs = categories.filter((s) => idOf(s.parentCategory) === c._id);
              return (
                <li key={c._id} className={`group overflow-hidden max-md:last:odd:col-span-2 ${card}`}>
                  <Link to={categoryUrl(c.name)} className="block">
                    <span className="block aspect-[5/4] overflow-hidden max-md:group-last:group-odd:aspect-[5/2] bg-[#F5F0EB]"><CategoryPicture category={c} picture={pictures.get(c.name)} /></span>
                    <span className="flex min-h-13 items-center justify-between gap-1 px-3 py-2 text-sm font-semibold leading-tight text-[#241A1D]">
                      {c.name} <ChevronRight className="h-4 w-4 shrink-0 text-[#8B6F63]" aria-hidden="true" />
                    </span>
                  </Link>
                  {subs.length > 0 && (
                    <ul className="border-t border-[#EDE5DF] px-3 py-1">
                      {subs.map((s) => <li key={s._id}><Link to={categoryUrl(s.name)} className="flex min-h-10 items-center text-sm text-[#5B1830]">{s.name}</Link></li>)}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <h2 className={`mt-7 ${heading}`}>More from International Tijarat</h2>
        <ul className={`mt-3 divide-y divide-[#EDE5DF] ${card}`}>
          {SERVICES.map(({ icon, title, text, to }) => (
            <li key={to}>
              <Link to={to} className="flex min-h-16 items-center gap-4 px-4 py-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F4E9ED] text-[#5B1830]">{React.createElement(icon, { className: 'h-5 w-5', strokeWidth: 1.7, 'aria-hidden': true })}</span>
                <span className="flex-1"><span className="block font-semibold text-[#241A1D]">{title}</span><span className="block text-sm text-[#6B6163]">{text}</span></span>
                <ChevronRight className="h-5 w-5 text-[#8B6F63]" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
};

export default CategoriesPage;
