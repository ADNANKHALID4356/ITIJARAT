import React from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ChevronRight, Heart, X } from 'lucide-react';
import ProductCard from '../components/home/ProductCard';
import { removeFromWishlist, useWishlist } from '../utils/wishlist';

const GRID = 'mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5';
const IMAGE_SIZES = '(min-width: 1280px) 19vw, (min-width: 1024px) 24vw, (min-width: 640px) 31vw, 46vw';

/** /wishlist: products saved with the heart button on this device. */
const WishlistPage = () => {
  const items = useWishlist();

  return (
    <div className="min-h-screen bg-[#FAF7F3] font-body">
      <Helmet><title>Saved items | International Tijarat</title></Helmet>
      <main className="mx-auto max-w-[1500px] px-3 pb-14 pt-4 sm:px-5">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm text-[#6B6163]">
          <Link to="/" className="hover:text-[#5B1830] hover:underline">Home</Link>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
          <span aria-current="page" className="text-[#241A1D]">Saved items</span>
        </nav>
        <h1 className="mt-3 font-display text-3xl font-bold text-[#241A1D]">Saved items</h1>
        <p className="mt-1 text-[#6B6163]">
          {items.length ? `${items.length} ${items.length === 1 ? 'item' : 'items'} saved on this device.` : 'Tap the heart on any product to save it here.'}
        </p>

        {items.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-[#E8DED8] bg-white px-6 py-12 text-center">
            <Heart className="mx-auto h-10 w-10 text-[#C9B4AB]" aria-hidden="true" />
            <p className="mt-3 font-semibold text-[#241A1D]">Nothing saved yet</p>
            <Link to="/products" className="mt-5 inline-flex min-h-12 items-center rounded-lg bg-[#5B1830] px-8 font-semibold text-white hover:bg-[#350A1B]">Browse products</Link>
          </div>
        ) : (
          <ul className={GRID}>
            {items.map((p) => (
              <li key={p._id} className="relative">
                <ProductCard product={p} sizes={IMAGE_SIZES} />
                <button type="button" onClick={() => removeFromWishlist(p._id)} aria-label={`Remove ${p.title} from saved items`}
                  className="absolute right-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DED8] bg-white/95 text-[#6B6163] shadow-sm hover:text-[#5B1830]">
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-6 text-sm text-[#6B6163]">Prices and stock can change; the product page always shows the current price.</p>
      </main>
    </div>
  );
};

export default WishlistPage;
