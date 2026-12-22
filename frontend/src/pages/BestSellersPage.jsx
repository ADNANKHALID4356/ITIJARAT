import React from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import API from '../api';
import ProductCard from '../components/home/ProductCard';
import { bestSellerBadge, bestSellerSubtitle } from '../utils/bestSellers';
import { generateCanonicalUrl } from '../utils/seoHelpers';

const IMAGE_SIZES = '(min-width: 1280px) 19vw, (min-width: 1024px) 24vw, (min-width: 640px) 31vw, 46vw';
const GRID = 'mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5';

/** Every best seller: the page behind "See all" in the homepage section. */
const BestSellersPage = () => {
  const { data: products = [], isPending, isError, refetch } = useQuery({
    queryKey: ['best-sellers'],
    queryFn: async () => (await API.get('/special/best-sellers/list')).data.products,
    staleTime: 60 * 1000
  });

  return (
    <div className="min-h-screen bg-[#FAF7F3] font-body">
      <Helmet>
        <title>Best Sellers | International Tijarat</title>
        <meta name="description" content="Best-selling and popular products at International Tijarat, with free shipping on orders of PKR 10,000 or more." />
        <link rel="canonical" href={generateCanonicalUrl('/best-sellers')} />
      </Helmet>

      <main className="mx-auto max-w-[1500px] px-3 pb-14 pt-4 sm:px-5">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm text-[#6B6163]">
          <Link to="/" className="hover:text-[#5B1830] hover:underline">Home</Link>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
          <span aria-current="page" className="text-[#241A1D]">Best Sellers</span>
        </nav>

        <header className="mt-3 rounded-2xl border-t-[3px] border-[#D9B36C] bg-[#2A1911] px-5 py-7 sm:px-8">
          <h1 className="font-display text-3xl font-bold text-[#F3DDB0] sm:text-4xl">Best Sellers</h1>
          <p className="mt-1 text-[#DCCDBD]">{bestSellerSubtitle(products)}</p>
        </header>

        {isPending && (
          <div className={GRID} role="status" aria-label="Loading best sellers">
            {Array.from({ length: 10 }, (_, i) => <div key={i} className="aspect-[3/5] animate-pulse rounded-xl bg-[#EFE7E1]" />)}
          </div>
        )}
        {isError && (
          <div className="py-16 text-center" role="alert">
            <p className="text-[#241A1D]">We could not load the best sellers just now.</p>
            <button type="button" onClick={() => refetch()} className="mt-4 min-h-11 rounded-lg bg-[#5B1830] px-6 font-semibold text-white hover:bg-[#350A1B]">Try again</button>
          </div>
        )}
        {!isPending && !isError && products.length === 0 && (
          <div className="py-16 text-center">
            <p className="text-[#241A1D]">There are no best sellers to show yet.</p>
            <Link to="/products" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-[#5B1830] px-6 font-semibold text-white hover:bg-[#350A1B]">Browse all products</Link>
          </div>
        )}
        {products.length > 0 && (
          <div className={GRID}>
            {products.map((p) => <ProductCard key={p._id} product={p} sizes={IMAGE_SIZES} badge={bestSellerBadge(p)} />)}
          </div>
        )}
      </main>
    </div>
  );
};

export default BestSellersPage;
