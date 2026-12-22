const cacheService = require('./cacheService');
const { purgeCloudflareUrls } = require('./cloudflarePurge');

/** Drop cached homepage + product responses (server cache and Cloudflare). */
const invalidateStorefront = async () => {
  await cacheService.del('cache:/api/homepage/all-data');
  await cacheService.clearPattern('cache:/api/products*');
  const siteUrl = process.env.SITE_URL || 'https://internationaltijarat.com';
  purgeCloudflareUrls([`${siteUrl}/api/homepage/all-data`, `${siteUrl}/`]);
};

module.exports = { invalidateStorefront };
