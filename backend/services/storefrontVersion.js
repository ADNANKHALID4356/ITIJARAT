/**
 * Storefront version: a number that changes whenever an admin (or a job such
 * as the sales counter) changes anything the public pages show.
 *
 * Why: Cloudflare caches everything under /api/homepage/ at its edge and tells
 * browsers to keep it for hours, whatever this server says. A purge needs API
 * credentials and does not reach browsers at all. So the storefront asks for
 * /api/homepage/all-data?v=<version>: an unchanged version is served straight
 * from Cloudflare and the browser, and a change is a new address, which no
 * cache has, so it is fresh at once.
 *
 * The version is kept in MongoDB, so restarts and several server processes
 * agree on it. Each process re-reads it at most every few seconds.
 *
 * Each server start moves the version on once: a deploy can change what the
 * responses look like without any data changing, and old copies must not stay.
 */
const JobState = require('../models/JobState');

const KEY = 'storefront-version';
const READ_EVERY_MS = 3000;

let known = 0;
let readAt = 0;
let reading = null;
let startedUp = null;

const read = async () => {
  const doc = await JobState.findById(KEY).select('lastRunAt').lean();
  return doc?.lastRunAt ? doc.lastRunAt.getTime() : 0;
};

/** The current version (milliseconds since 1970 of the last change; 0 = never changed). */
const getStorefrontVersion = async () => {
  // eslint-disable-next-line no-use-before-define -- defined below, used only after load
  if (!startedUp) startedUp = bumpStorefrontVersion();
  await startedUp;
  if (Date.now() - readAt < READ_EVERY_MS) return known;
  if (!reading) {
    reading = read()
      .then((v) => { known = Math.max(known, v); readAt = Date.now(); return known; })
      .catch(() => known) // database briefly unavailable: keep the last answer
      .finally(() => { reading = null; });
  }
  return reading;
};

/** Record a change. Never moves backwards, even with several servers. */
const bumpStorefrontVersion = async () => {
  const now = new Date(Math.max(Date.now(), known + 1));
  try {
    const doc = await JobState.findOneAndUpdate(
      { _id: KEY },
      { $max: { lastRunAt: now } },
      { upsert: true, returnDocument: 'after', projection: 'lastRunAt' }
    ).lean();
    known = Math.max(known, doc?.lastRunAt?.getTime() || now.getTime());
  } catch {
    known = Math.max(known, now.getTime());
  }
  readAt = Date.now();
  return known;
};

module.exports = { getStorefrontVersion, bumpStorefrontVersion };
