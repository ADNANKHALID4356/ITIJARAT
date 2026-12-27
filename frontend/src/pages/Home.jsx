// src/pages/Home.jsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { homeQuery } from '../utils/storefront';

import HeroSection from '../components/HeroSection';
import HeroCardCarousel, { HeroCardCarouselSkeleton } from '../components/HeroCardCarousel';
import DynamicHomepageCards from '../components/DynamicHomepageCards';
import { categoryUrl, CustomerReviews, ProductRow, PromiseRibbon, RowSkeleton } from '../components/home/HomeSections';
import BestSellers from '../components/home/BestSellers';
import FeaturedSpotlight from '../components/home/FeaturedSpotlight';

const Home = () => {
  // Versioned request: fresh right after an admin change, cached otherwise (utils/storefront.js)
  const { data, isPending, isError, refetch } = useQuery(homeQuery);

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
      <DynamicHomepageCards cards={data?.homepageCards} loading={isPending} />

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
