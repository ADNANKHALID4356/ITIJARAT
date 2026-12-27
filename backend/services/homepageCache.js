const cacheService = require('./cacheService');
const { purgeCloudflareUrls } = require('./cloudflarePurge');
const { bumpStorefrontVersion } = require('./storefrontVersion');

/**
 * Call after any change the public pages show (products, categories, homepage
 * sections, hero cards, banners, prices, reviews, sales counts).
 *
 * Order matters: the server's cached responses are dropped first, then the
 * storefront version moves on, so whoever sees the new version gets new data.
 * The Cloudflare purge (when credentials are set) only helps older clients
 * that still ask for the unversioned address.
 */
const invalidateStorefront = async () => {
  await cacheService.del('cache:/api/homepage/all-data');
  await Promise.all([
    cacheService.clearPattern('cache:*/homepage*'),
    cacheService.clearPattern('cache:*/products*'),
    cacheService.clearPattern('cache:*/categories*'),
  ]);
  await bumpStorefrontVersion();
  const siteUrl = process.env.SITE_URL || 'https://internationaltijarat.com';
  purgeCloudflareUrls([`${siteUrl}/api/homepage/all-data`, `${siteUrl}/api/homepage/cards`, `${siteUrl}/`]);
};

module.exports = { invalidateStorefront };
