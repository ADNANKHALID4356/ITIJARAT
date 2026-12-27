/**
 * Units sold per product.
 *
 *   salesCount (shown to customers) = autoSalesCount + manualSalesCount
 *
 * autoSalesCount is recalculated from the orders every time, never added to,
 * so running it twice (or after a missed run) cannot count anything twice.
 *
 * What counts as sold:
 * - only original orders: the admin and vendor parts of a split order copy the
 *   original's items (Order.parentOrderId, VendorOrder), so they are skipped;
 * - an item that is delivered, or that is in a delivered order and was not
 *   cancelled. Placed, processing, shipped and cancelled items never count;
 * - minus units whose return was received or refunded.
 *
 * When it runs: every 5 minutes for products in orders changed since the last
 * run, once a day for every product (also catches deleted orders), and at once
 * when an admin changes the manual figure.
 */
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Product = require('../models/Product');
const JobState = require('../models/JobState');
const { invalidateStorefront } = require('./homepageCache');

const CANCELLED = ['cancelled', 'cancelled_by_customer', 'cancelled_by_user'];
const RETURNED = ['received', 'refunded'];
const MANUAL_MAX = 1000000;
const LOG_SIZE = 20;
const JOB = 'salesCounter';
const SYNC_EVERY_MS = 5 * 60 * 1000;
const FULL_EVERY_MS = 24 * 60 * 60 * 1000;
const OVERLAP_MS = 60 * 1000; // re-read the last minute: covers clock skew between app servers

/** Delivered units per product, for the given products (or all when productIds is null). */
const countDeliveredUnits = async (productIds = null) => {
  const ids = productIds && productIds.map((id) => new mongoose.Types.ObjectId(String(id)));
  const forProducts = ids ? { 'cart.productId': { $in: ids } } : {};
  const rows = await Order.aggregate([
    { $match: { parentOrderId: null, ...forProducts, $or: [{ status: 'delivered' }, { 'cart.status': 'delivered' }] } },
    { $unwind: '$cart' },
    { $match: { 'cart.productId': ids ? { $in: ids } : { $ne: null } } },
    {
      $match: {
        $or: [
          { 'cart.status': 'delivered' },
          { status: 'delivered', 'cart.status': { $nin: CANCELLED } }
        ]
      }
    },
    // One row per order and product: a product can be in two lines (two sizes),
    // but its returned units must only be subtracted once.
    {
      $group: {
        _id: { order: '$_id', product: '$cart.productId' },
        units: { $sum: { $max: [{ $ifNull: ['$cart.quantity', 1] }, 0] } },
        returnStatus: { $first: '$returnRequest.status' },
        returnItems: { $first: '$returnRequest.items' }
      }
    },
    {
      $project: {
        product: '$_id.product',
        units: {
          $max: [0, {
            $subtract: ['$units', {
              $cond: [
                { $in: ['$returnStatus', RETURNED] },
                {
                  $sum: {
                    $map: {
                      input: { $filter: { input: { $ifNull: ['$returnItems', []] }, as: 'r', cond: { $eq: ['$$r.productId', '$_id.product'] } } },
                      as: 'r',
                      in: { $ifNull: ['$$r.quantity', 0] }
                    }
                  }
                },
                0
              ]
            }]
          }]
        }
      }
    },
    { $group: { _id: '$product', units: { $sum: '$units' } } }
  ]);
  return new Map(rows.map((r) => [String(r._id), r.units]));
};

/**
 * Write autoSalesCount (and the total) for these products. Only products whose
 * figure changed are written. The total reads manualSalesCount at write time,
 * so a manual edit made meanwhile is never overwritten.
 */
const applyCounts = async (productIds, counts) => {
  if (!productIds.length) return 0;
  const now = new Date();
  const ops = productIds.map((id) => {
    const auto = counts.get(String(id)) || 0;
    const total = { $add: [auto, { $ifNull: ['$manualSalesCount', 0] }] };
    return {
      updateOne: {
        filter: {
          _id: id,
          $expr: { $or: [{ $ne: [{ $ifNull: ['$autoSalesCount', 0] }, auto] }, { $ne: [{ $ifNull: ['$salesCount', 0] }, total] }] }
        },
        update: [{ $set: { autoSalesCount: auto, salesCount: total, salesCountUpdatedAt: now } }],
        timestamps: false
      }
    };
  });
  const result = await Product.bulkWrite(ops, { ordered: false });
  return result.modifiedCount || 0;
};

/** Recalculate the given products; returns how many changed. */
const recalculate = async (productIds) => {
  const ids = [...new Set(productIds.map(String))].filter((id) => mongoose.isValidObjectId(id));
  if (!ids.length) return 0;
  const changed = await applyCounts(ids, await countDeliveredUnits(ids));
  if (changed) await invalidateStorefront();
  return changed;
};

/** Every product. Used daily and by scripts/recompute-sales.js. */
const recalculateAll = async ({ dryRun = false } = {}) => {
  const [counts, products] = await Promise.all([
    countDeliveredUnits(null),
    Product.find({}).select('_id title autoSalesCount manualSalesCount salesCount').lean()
  ]);
  const changes = products
    .map((p) => {
      const auto = counts.get(String(p._id)) || 0;
      const total = auto + (p.manualSalesCount || 0);
      return { id: p._id, title: p.title, auto, manual: p.manualSalesCount || 0, total, before: p.salesCount || 0, beforeAuto: p.autoSalesCount || 0 };
    })
    .filter((c) => c.auto !== c.beforeAuto || c.total !== c.before);
  if (dryRun) return { products: products.length, changes };
  const changed = await applyCounts(changes.map((c) => c.id), counts);
  if (changed) await invalidateStorefront();
  return { products: products.length, changes, changed };
};

/** Products in orders changed since the last run. */
const syncChangedOrders = async () => {
  const startedAt = new Date();
  const state = await JobState.findById(JOB).lean();
  if (!state?.lastRunAt) {
    const result = await recalculateAll();
    await JobState.updateOne({ _id: JOB }, { $set: { lastRunAt: startedAt } }, { upsert: true });
    return result.changed || 0;
  }
  const since = new Date(state.lastRunAt.getTime() - OVERLAP_MS);
  const productIds = await Order.distinct('cart.productId', { updatedAt: { $gt: since } });
  const changed = await recalculate(productIds.filter(Boolean));
  await JobState.updateOne({ _id: JOB }, { $set: { lastRunAt: startedAt } }, { upsert: true });
  return changed;
};

class SalesError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

/** Admin: set the units sold outside the website (audited, last 20 changes kept). */
const setManualSales = async ({ productId, value, reason = '', adminId }) => {
  if (!mongoose.isValidObjectId(productId)) throw new SalesError('Invalid product id');
  if (!Number.isInteger(value) || value < 0 || value > MANUAL_MAX) {
    throw new SalesError(`Sold units must be a whole number from 0 to ${MANUAL_MAX.toLocaleString('en-US')}`);
  }
  if (typeof reason !== 'string' || reason.length > 200) throw new SalesError('Reason must be 200 characters or fewer');

  const current = await Product.findById(productId).select('manualSalesCount').lean();
  if (!current) throw new SalesError('Product not found', 404);
  const from = current.manualSalesCount || 0;
  const entry = { from, to: value, reason: reason.trim(), by: adminId ? new mongoose.Types.ObjectId(String(adminId)) : undefined, at: new Date() };

  const updated = await Product.findOneAndUpdate(
    { _id: productId },
    [{
      $set: {
        manualSalesCount: value,
        salesCount: { $add: [{ $ifNull: ['$autoSalesCount', 0] }, value] },
        salesCountUpdatedAt: '$$NOW',
        manualSalesLog: { $slice: [{ $concatArrays: [[entry], { $ifNull: ['$manualSalesLog', []] }] }, LOG_SIZE] }
      }
    }],
    { returnDocument: 'after', timestamps: false, updatePipeline: true, projection: 'salesCount autoSalesCount manualSalesCount manualSalesLog' }
  ).lean();
  await invalidateStorefront();
  return updated;
};

let running = false;
const runSafely = (label, fn) => async () => {
  if (running) return; // a slow run is still going: skip this tick
  running = true;
  try { await fn(); } catch (err) { console.error(`[salesCounter] ${label} failed:`, err.message); } finally { running = false; }
};

/** Start the schedule. Safe on several app servers: every run gives the same result. */
const startSalesCounter = () => {
  const sync = runSafely('sync', syncChangedOrders);
  const full = runSafely('daily recount', recalculateAll);
  setTimeout(sync, 30 * 1000).unref?.();
  setInterval(sync, SYNC_EVERY_MS).unref?.();
  setInterval(full, FULL_EVERY_MS).unref?.();
};

module.exports = {
  countDeliveredUnits, recalculate, recalculateAll, syncChangedOrders, setManualSales, startSalesCounter, SalesError,
  CANCELLED, RETURNED, MANUAL_MAX
};
