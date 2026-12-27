// src/pages/Home.jsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';

import HeroSection from '../components/HeroSection';
import HeroCardCarousel, { HeroCardCarouselSkeleton } from '../components/HeroCardCarousel';
import DynamicHomepageCards from '../components/DynamicHomepageCards';
import { categoryUrl, CustomerReviews, ProductRow, PromiseRibbon, RowSkeleton } from '../components/home/HomeSections';
import BestSellers from '../components/home/BestSellers';
import FeaturedSpotlight from '../components/home/FeaturedSpotlight';

/** The homepage data index.html started fetching early, used once (null when absent or failed). */
const takeEarlyHomeData = () => {
  const early = window.__IT_HOME_DATA__;
  window.__IT_HOME_DATA__ = undefined;
  return early || null;
};

const Home = () => {
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['homepage-all'],
    queryFn: async () => (await takeEarlyHomeData()) || (await axios.get('/api/homepage/all-data')).data,
    staleTime: 30 * 1000, // refresh quickly to show admin changes
    gcTime: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true
  });

  const rows = data?.specialProducts || {};
  const sections = (data?.staticCategories || []).filter((s) => s?.category?.name);

  return (
    <div className="min-h-screen bg-[#FAF7F3]">
      <h1 className="sr-only">International Tijarat - Premium Online Shopping in Pakistan</h1>

      <PromiseRibbon />

      {/* Hero: admin-managed card carousel, or the banner slider when no card is live */}
      {isPending ? <HeroCardCarouselSkeleton />
        : data?.heroCards?.length > 0 ? <HeroCardCarousel cards={data.heroCards} />
          : <HeroSection banners={data?.banners || []} hideCards />}
      <DynamicHomepageCards />

      <div className="home-stack">
        {isPending && <><RowSkeleton /><RowSkeleton /></>}

        {isError && !data && (
          <div className="rail rail--light py-12 text-center" role="alert">
            <p className="text-[#241A1D]">We could not load our products just now.</p>
            <button type="button" onClick={() => refetch()} className="mt-4 rounded-md bg-[#5B1830] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#350A1B]">Try again</button>
          </div>
        )}

        {data && (
          <>
            {sections.map((s) => (
              <ProductRow key={s._id} title={s.category.name} linkTo={categoryUrl(s.category.name)} products={s.selectedProducts} />
            ))}
            <BestSellers products={rows.bestSellers} />
            <FeaturedSpotlight products={rows.featured} />
            <ProductRow title="The Premium Collection" eyebrow="Hand-picked" subtitle="Our finest pieces, chosen by our team" tone="premium" products={rows.premium} />
            <ProductRow title="New Arrivals" subtitle="Just added to the shop" products={rows.newArrivals} linkTo="/products" />
            <CustomerReviews reviews={data.reviews} />
          </>
        )}
      </div>

    </div>
  );
};

export default Home;
