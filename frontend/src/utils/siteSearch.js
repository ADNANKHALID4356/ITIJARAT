import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import API from '../api';

/** Result types in tab order, with the words shown to customers. */
export const SEARCH_TYPES = [
  { key: 'product', label: 'Products', one: 'Product' },
  { key: 'category', label: 'Categories', one: 'Category' },
  { key: 'wholesale', label: 'Wholesale', one: 'Wholesale' },
  { key: 'used', label: 'Used items', one: 'Used' },
  { key: 'property', label: 'Property', one: 'Property' }
];
export const typeLabel = (key) => SEARCH_TYPES.find((t) => t.key === key)?.one || '';

export const searchUrl = (q, type) => {
  const params = new URLSearchParams({ q: q.trim() });
  if (type && type !== 'all') params.set('type', type);
  return `/search?${params}`;
};

/** A value that only changes after the user stops typing for `delay` ms. */
export const useDebounced = (value, delay = 200) => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return settled;
};

/** GET /api/search: `{ counts, results }`, best matches first. */
export const useSiteSearch = (q, { type = 'all', limit = 10, enabled = true } = {}) => {
  const query = q.trim();
  return useQuery({
    queryKey: ['site-search', query.toLowerCase(), type, limit],
    queryFn: async ({ signal }) => (await API.get('/search', { params: { q: query, type, limit }, signal })).data,
    enabled: enabled && query.length >= 2,
    staleTime: 60 * 1000,
    placeholderData: keepPreviousData
  });
};

// ---- recent searches, kept on this device only ----
const RECENT_KEY = 'recentSearches';
export const getRecentSearches = () => {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; }
};
export const saveRecentSearch = (q) => {
  const term = q.trim();
  if (term.length < 2) return;
  const rest = getRecentSearches().filter((t) => t.toLowerCase() !== term.toLowerCase());
  localStorage.setItem(RECENT_KEY, JSON.stringify([term, ...rest].slice(0, 5)));
};
export const clearRecentSearches = () => localStorage.removeItem(RECENT_KEY);

/**
 * Splits `text` into [{ text, hit }] parts where the query words match,
 * ignoring case and accents ("decor" marks "Décor").
 */
export const highlightParts = (text = '', query = '') => {
  const words = query.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/).filter((w) => w.length > 0)
    .map((w) => (w.length > 4 ? w.replace(/(ches|shes|xes)$/, (m) => m.slice(0, -2)).replace(/s$/, '') : w)); // "watches" marks "Watch"
  if (!words.length) return [{ text, hit: false }];
  const chars = [...text];
  // one folded letter per original letter, so positions line up
  const folded = chars.map((ch) => ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().charAt(0) || ch).join('');
  const marks = new Array(chars.length).fill(false);
  words.forEach((w) => {
    for (let i = folded.indexOf(w); i !== -1; i = folded.indexOf(w, i + 1)) {
      // only at the start of a word, so "or" does not light up the middle of "decor"
      if (i === 0 || !/[a-z0-9]/.test(folded[i - 1])) marks.fill(true, i, i + w.length);
    }
  });
  const parts = [];
  chars.forEach((ch, i) => {
    const last = parts[parts.length - 1];
    if (last && last.hit === marks[i]) last.text += ch;
    else parts.push({ text: ch, hit: marks[i] });
  });
  return parts;
};
