/**
 * Content Security Policy for the shop, added to index.html at build time
 * (vite.config.js). Keep the nginx header in nginx-cache-config.conf in step.
 *
 * Inline scripts are allowed ('unsafe-inline') because index.html has small
 * boot scripts and Google Tag Manager can add inline tags; scripts from other
 * sites are limited to the tag services below. Add a host here when a new
 * marketing tag is set up in Tag Manager.
 */
const TAG_HOSTS = [
  'https://www.googletagmanager.com',
  'https://*.googletagmanager.com',
  'https://www.google-analytics.com',
  'https://*.google-analytics.com',
  'https://*.analytics.google.com',
  'https://*.g.doubleclick.net',
  'https://www.google.com',
  'https://connect.facebook.net',
  'https://www.facebook.com',
];

// Cloudflare Web Analytics, which Cloudflare injects when it is switched on for the zone.
const CLOUDFLARE_SCRIPT = 'https://static.cloudflareinsights.com';
const CLOUDFLARE_BEACON = 'https://cloudflareinsights.com';

const originOf = (url) => {
  try { return new URL(url).origin; } catch { return null; }
};

/** The policy as one header/meta value. `apiUrl` is VITE_API_BASE_URL. */
export const buildCsp = ({ apiUrl } = {}) => {
  const api = originOf(apiUrl);
  const extra = api ? [api] : [];
  const directives = {
    'default-src': ["'self'"],
    'base-uri': ["'self'"],
    'object-src': ["'none'"],
    'form-action': ["'self'"],
    'script-src': ["'self'", "'unsafe-inline'", ...TAG_HOSTS, CLOUDFLARE_SCRIPT],
    'style-src': ["'self'", "'unsafe-inline'"],
    'font-src': ["'self'", 'data:'],
    'img-src': ["'self'", 'data:', 'blob:', 'https:', ...extra],
    'media-src': ["'self'", 'blob:', 'https:', ...extra],
    'connect-src': ["'self'", ...extra, ...TAG_HOSTS, CLOUDFLARE_BEACON],
    'frame-src': ["'self'", 'https://www.googletagmanager.com', 'https://www.facebook.com', 'https://td.doubleclick.net'],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
  };
  return Object.entries(directives).map(([k, v]) => `${k} ${[...new Set(v)].join(' ')}`).join('; ');
};

/**
 * Vite plugin: opt every script in the built index.html out of Cloudflare
 * Rocket Loader. Rocket Loader rewrites script tags and defers them; on this
 * React app it delayed the first render by several seconds. data-cfasync="false"
 * tells Cloudflare to leave a script alone, whatever the zone setting is.
 */
export const noRocketLoaderPlugin = () => ({
  name: 'it-no-rocket-loader',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => html.replace(/<script(?![^>]*data-cfasync)/g, '<script data-cfasync="false"'),
  },
});

/** Vite plugin: put the policy first in <head> of the built index.html. */
export const cspPlugin = () => {
  let apiUrl;
  return {
    name: 'it-content-security-policy',
    apply: 'build',
    configResolved(config) { apiUrl = config.env.VITE_API_BASE_URL; },
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: buildCsp({ apiUrl }) }, injectTo: 'head-prepend' }],
  };
};
