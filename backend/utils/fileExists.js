/**
 * Cached "does this file exist?" for image-variant lookups.
 *
 * Product lists check up to 8 variant files per image (webp/avif at several
 * sizes) with fs.existsSync, which blocks the event loop: on a 24-product page
 * that was ~190 synchronous disk checks per request, about a quarter of the
 * response time. The answers rarely change, so they are kept in memory:
 *  - found:   10 minutes (a replaced image gets a new file name, so a stale
 *             "found" only ever refers to a path nothing links to any more)
 *  - missing: 1 minute  (variants made after upload show up quickly)
 * The map is bounded; when full it is simply cleared.
 */
const fs = require('fs');

const FOUND_TTL = 10 * 60 * 1000;
const MISSING_TTL = 60 * 1000;
const MAX_ENTRIES = 20000;
const cache = new Map();

const fileExists = (filePath) => {
  const now = Date.now();
  const hit = cache.get(filePath);
  if (hit && hit.until > now) return hit.exists;
  let exists = false;
  try { exists = fs.existsSync(filePath); } catch { exists = false; }
  if (cache.size >= MAX_ENTRIES) cache.clear();
  cache.set(filePath, { exists, until: now + (exists ? FOUND_TTL : MISSING_TTL) });
  return exists;
};

const clearFileExistsCache = () => cache.clear();

module.exports = { fileExists, clearFileExistsCache };
