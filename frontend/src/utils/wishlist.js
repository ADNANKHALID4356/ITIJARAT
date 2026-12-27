import { useSyncExternalStore } from 'react';

/**
 * Saved items ("wishlist"), kept on this device so it works without an account.
 * Each entry keeps what the Saved items page needs to show the product.
 */
const KEY = 'wishlist';
const EVENT = 'wishlist-change';
const MAX = 100;

let cache = null;
const read = () => {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY)) || []; } catch { cache = []; }
  return cache;
};
const write = (items) => {
  cache = items.slice(0, MAX);
  localStorage.setItem(KEY, JSON.stringify(cache));
  window.dispatchEvent(new Event(EVENT));
};

const subscribe = (callback) => {
  const onStorage = (e) => { if (e.key === KEY) { cache = null; callback(); } }; // other tabs
  window.addEventListener(EVENT, callback);
  window.addEventListener('storage', onStorage);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener('storage', onStorage); };
};

const idOf = (product) => String(product?._id || product?.id || '');

/** The fields saved for a product (enough to show it and link to it). */
const summary = (p) => ({
  _id: idOf(p), slug: p.slug, title: p.title, price: p.price, originalPrice: p.originalPrice,
  image: p.image || p.images?.[0], optimizedImage: p.optimizedImage, stock: p.stock,
  rating: p.rating, reviewCount: p.reviewCount, salesCount: p.salesCount, hasSizes: p.hasSizes, savedAt: Date.now()
});

export const toggleWishlist = (product) => {
  const id = idOf(product);
  if (!id) return false;
  const items = read();
  const saved = items.some((p) => p._id === id);
  write(saved ? items.filter((p) => p._id !== id) : [summary(product), ...items]);
  return !saved;
};

export const removeFromWishlist = (id) => write(read().filter((p) => p._id !== String(id)));

/** Saved items, newest first; re-renders when they change in any tab. */
export const useWishlist = () => useSyncExternalStore(subscribe, read, () => []);

export const useIsSaved = (product) => {
  const items = useWishlist();
  const id = idOf(product);
  return Boolean(id) && items.some((p) => p._id === id);
};
