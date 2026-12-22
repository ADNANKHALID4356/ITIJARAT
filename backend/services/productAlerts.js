/**
 * Back-in-stock and price-drop alerts.
 *
 * Stock and prices change through many paths (admin and seller edits,
 * cancelled orders, discount campaigns, imports), so instead of hooking each
 * one, a sweep compares waiting alerts with the products every few minutes.
 * It runs on a timer on normal servers and from request traffic on
 * serverless hosting, like the discount sync.
 */
const crypto = require('crypto');
const mongoose = require('mongoose');
const ProductAlert = require('../models/ProductAlert');
const Product = require('../models/Product');
const { emailService } = require('./emailService');

const SWEEP_EVERY_MS = 5 * 60 * 1000;
const BATCH = 200;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TYPES = ['back_in_stock', 'price_drop'];

const isLive = (p) => p && p.isActive !== false && p.isVisible !== false;

class AlertError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** Validates and saves a sign-up. Signing up twice is not an error. */
const subscribe = async ({ productId, email, type }) => {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!mongoose.isValidObjectId(productId)) throw new AlertError(404, 'Product not found');
  if (!TYPES.includes(type)) throw new AlertError(400, 'Choose what to be told about');
  if (cleanEmail.length > 254 || !EMAIL_RE.test(cleanEmail)) throw new AlertError(400, 'Enter a valid email address');

  const product = await Product.findById(productId).select('price stock isActive isVisible').lean();
  if (!isLive(product)) throw new AlertError(404, 'Product not found');
  if (type === 'back_in_stock' && Number(product.stock) > 0) throw new AlertError(409, 'This product is in stock now');

  try {
    await ProductAlert.create({
      product: product._id,
      email: cleanEmail,
      type,
      targetPrice: type === 'price_drop' ? Number(product.price) || 0 : undefined,
      token: crypto.randomBytes(24).toString('hex'),
    });
  } catch (err) {
    if (err.code !== 11000) throw err; // already waiting: same answer, nothing to add
  }
};

/** Stops an alert from its email link. Unknown tokens get the same answer. */
const unsubscribe = async (token) => {
  if (typeof token !== 'string' || !/^[a-f0-9]{48}$/.test(token)) return;
  await ProductAlert.updateOne({ token, active: true }, { $set: { active: false } });
};

const isDue = (alert, product) => {
  if (!isLive(product)) return false;
  if (alert.type === 'back_in_stock') return Number(product.stock) > 0;
  return Number(product.price) > 0 && Number(product.price) < Number(alert.targetPrice);
};

/** Sends every alert whose condition is met. Each alert is claimed before sending, so two sweeps never email twice. */
const sweepAlerts = async () => {
  const waiting = await ProductAlert.find({ active: true }).select('+token').sort({ createdAt: 1 }).limit(BATCH * 5).lean();
  if (!waiting.length) return { sent: 0 };
  const ids = [...new Set(waiting.map((a) => String(a.product)))];
  const products = new Map((await Product.find({ _id: { $in: ids } }).select('title price originalPrice stock isActive isVisible slug').lean())
    .map((p) => [String(p._id), p]));

  let sent = 0;
  for (const alert of waiting) {
    if (sent >= BATCH) break;
    const product = products.get(String(alert.product));
    if (!product) {
      await ProductAlert.updateOne({ _id: alert._id }, { $set: { active: false } });
      continue;
    }
    if (!isDue(alert, product)) continue;
    const claimed = await ProductAlert.updateOne({ _id: alert._id, active: true }, { $set: { active: false, notifiedAt: new Date() } });
    if (!claimed.modifiedCount) continue;
    try {
      await emailService.sendProductAlert(alert, product);
      sent += 1;
    } catch (err) {
      // give it back so the next sweep tries again
      await ProductAlert.updateOne({ _id: alert._id }, { $set: { active: true, notifiedAt: null } }).catch(() => {});
      console.error('Product alert email failed:', err.message);
    }
  }
  return { sent };
};

let lastSweep = 0;
let running = null;
const runSweep = () => {
  if (!running) {
    lastSweep = Date.now();
    running = sweepAlerts().finally(() => { running = null; });
  }
  return running;
};

/** Express middleware: sweep now and then without slowing the request. */
const alertsHeartbeat = (req, res, next) => {
  if (Date.now() - lastSweep > SWEEP_EVERY_MS) runSweep().catch((err) => console.error('Product alert sweep failed:', err.message));
  next();
};

const startAlertScheduler = () => {
  const tick = () => runSweep().catch((err) => console.error('Product alert sweep failed:', err.message));
  setTimeout(tick, 15000).unref?.();
  setInterval(tick, SWEEP_EVERY_MS).unref?.();
};

module.exports = { subscribe, unsubscribe, sweepAlerts: runSweep, alertsHeartbeat, startAlertScheduler, AlertError, isDue };
