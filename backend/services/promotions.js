/**
 * Discount campaigns: keeps product prices in step with the live campaigns.
 *
 * While a campaign applies, the product's `price` is the sale price (what is
 * charged everywhere: lists, cart, orders) and `originalPrice` the crossed-out
 * price. `product.promotion` keeps the regular prices so they are restored
 * exactly when the campaign ends, is paused or is deleted.
 *
 * syncPromotions() is idempotent and safe to run from several servers.
 * It runs on start-up, every minute, after admin changes, and (for
 * serverless hosting) on demand through ensurePromotionsFresh().
 */
const Promotion = require('../models/Promotion');
const Product = require('../models/Product');
const { promotedFields } = require('../utils/promotionMath');
const { invalidateStorefront } = require('./homepageCache');
const cacheInvalidator = require('../utils/cacheInvalidator');

const FRESH_FOR_MS = 60 * 1000;
let lastSync = 0;
let running = null;

const statusOf = (promo, now = new Date()) => {
  if (!promo.isActive) return 'paused';
  if (now < promo.startsAt) return 'scheduled';
  if (now >= promo.endsAt) return 'ended';
  return 'live';
};

const ids = (list) => (list || []).map(String);

const matches = (promo, product) => {
  if (product.vendor && !promo.includeVendorProducts) return false;
  if (promo.appliesTo === 'all') return true;
  if (promo.appliesTo === 'products') return ids(promo.products).includes(String(product._id));
  const wanted = new Set(ids(promo.categories));
  return [...ids(product.category), ...ids(product.mainCategory), ...ids(product.subCategory)].some((c) => wanted.has(c));
};

/** The regular prices: stored ones while promoted, else the current ones. */
const baseOf = (p) => (p.promotion?.campaign
  ? { price: p.promotion.basePrice, originalPrice: p.promotion.baseOriginalPrice ?? null, discount: p.promotion.baseDiscount ?? 0 }
  : { price: p.price, originalPrice: p.originalPrice ?? null, discount: p.discount ?? 0 });

/** The live campaign that saves the customer the most on this product, if any. */
const bestFor = (product, live) => {
  const base = baseOf(product);
  let best = null;
  for (const promo of live) {
    if (!matches(promo, product)) continue;
    const { price } = promotedFields(base, promo);
    if (price >= base.price) continue;
    // Bigger saving wins; ties go to the earlier campaign, so it does not flip
    if (!best || price < best.price || (price === best.price && promo.createdAt < best.promo.createdAt)) best = { promo, price };
  }
  return best?.promo || null;
};

const syncPromotions = async () => {
  const now = new Date();
  const live = await Promotion.find({ isActive: true, startsAt: { $lte: now }, endsAt: { $gt: now } }).lean();

  const scope = [{ 'promotion.campaign': { $exists: true } }];
  if (live.some((p) => p.appliesTo === 'all')) scope.push({});
  else {
    const productIds = live.flatMap((p) => p.products || []);
    const categoryIds = live.flatMap((p) => p.categories || []);
    if (productIds.length) scope.push({ _id: { $in: productIds } });
    if (categoryIds.length) scope.push({ category: { $in: categoryIds } }, { mainCategory: { $in: categoryIds } }, { subCategory: { $in: categoryIds } });
  }
  const products = await Product.find({ $or: scope })
    .select('price originalPrice discount vendor category mainCategory subCategory promotion')
    .lean();

  const ops = [];
  for (const p of products) {
    const promo = bestFor(p, live);
    const base = baseOf(p);
    // Only touch a product whose price is still what we read
    const filter = { _id: p._id, price: p.price };

    if (!promo) {
      if (p.promotion?.campaign) {
        ops.push({ updateOne: { filter, update: { $set: { price: base.price, originalPrice: base.originalPrice, discount: base.discount }, $unset: { promotion: '' } } } });
      }
      continue;
    }

    const fields = promotedFields(base, promo);
    const same = String(p.promotion?.campaign) === String(promo._id) && p.promotion.value === promo.value
      && p.promotion.type === promo.type && p.price === fields.price && +new Date(p.promotion.endsAt) === +promo.endsAt
      && p.promotion.name === promo.name;
    if (same) continue;
    ops.push({
      updateOne: {
        filter,
        update: {
          $set: {
            ...fields,
            promotion: {
              campaign: promo._id, name: promo.name, type: promo.type, value: promo.value, endsAt: promo.endsAt,
              basePrice: base.price, baseOriginalPrice: base.originalPrice, baseDiscount: base.discount,
            },
          },
        },
      },
    });
  }

  if (ops.length) {
    await Product.bulkWrite(ops, { ordered: false });
    await Promise.allSettled([invalidateStorefront(), cacheInvalidator.invalidateProducts()]);
  }
  lastSync = Date.now();
  return { changed: ops.length, live: live.length };
};

/** Runs one sync at a time; callers share the result. */
const runSync = () => {
  if (!running) running = syncPromotions().finally(() => { running = null; });
  return running;
};

/** Syncs when the last sync is older than a minute (for hosts without timers). */
const ensurePromotionsFresh = () => (Date.now() - lastSync > FRESH_FOR_MS ? runSync() : Promise.resolve(null));

/** Express middleware: keep prices current without slowing reads down. */
const promotionsHeartbeat = (req, res, next) => {
  ensurePromotionsFresh().catch((err) => console.error('Promotion sync failed:', err.message));
  next();
};

/** Express middleware for order creation: wait, so a sale that just ended is not charged. */
const promotionsBeforeOrder = async (req, res, next) => {
  try { await ensurePromotionsFresh(); } catch (err) { console.error('Promotion sync failed:', err.message); }
  next();
};

const startPromotionScheduler = () => {
  const tick = () => runSync().catch((err) => console.error('Promotion sync failed:', err.message));
  setTimeout(tick, 5000).unref?.();
  setInterval(tick, FRESH_FOR_MS).unref?.();
};

module.exports = { statusOf, syncPromotions: runSync, ensurePromotionsFresh, promotionsHeartbeat, promotionsBeforeOrder, startPromotionScheduler, matches };
