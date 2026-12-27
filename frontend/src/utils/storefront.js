/**
 * Homepage data, always as fresh as the last admin change.
 *
 * Cloudflare and browsers keep /api/homepage/* for hours, so the data is asked
 * for under the current storefront version: /api/homepage/all-data?v=<version>.
 * An unchanged version is answered from those caches (fast); after any admin
 * change the version is new, so the address is new and the data is fresh.
 * The version itself comes from a tiny endpoint that is never cached.
 * (backend: services/storefrontVersion.js)
 *
 * index.html starts the same two requests before the app loads, on the
 * homepage only; takeEarlyHomeData() hands that result over once.
 */
export const HOME_QUERY_KEY = ['homepage-all'];

const getJson = async (url) => {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
};

export const fetchStorefrontVersion = async () => {
  try {
    return (await getJson('/api/storefront/version')).v || 0;
  } catch {
    return 0; // older server or a hiccup: fall back to the unversioned address
  }
};

export const fetchHomeData = async () => {
  const v = await fetchStorefrontVersion();
  return getJson(v ? `/api/homepage/all-data?v=${v}` : '/api/homepage/all-data');
};

/** The homepage data index.html started fetching early, used once (null when absent or failed). */
export const takeEarlyHomeData = async () => {
  const early = typeof window !== 'undefined' ? window.__IT_HOME_DATA__ : null;
  if (!early) return null;
  window.__IT_HOME_DATA__ = undefined;
  try {
    return await early;
  } catch {
    return null;
  }
};

/** React Query options shared by every page that shows homepage data. */
export const homeQuery = {
  queryKey: HOME_QUERY_KEY,
  queryFn: async () => (await takeEarlyHomeData()) || fetchHomeData(),
  // Checking costs one tiny request; unchanged data then comes from the caches
  staleTime: 30 * 1000,
  gcTime: 5 * 60 * 1000,
  refetchOnWindowFocus: true,
  refetchOnReconnect: true
};
