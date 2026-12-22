/**
 * Checkout options the admin controls, kept in the single SiteSettings document.
 * Order creation asks here, so a browser cannot choose a payment method the
 * shop has switched off.
 */
const SiteSettings = require('../models/SiteSettings');

const SETTINGS_KEY = 'site_branding';
const MAX_LIMIT = 100000000; // PKR, guards against typos such as an extra zero run

const toCheckout = (doc) => ({
  // on unless an admin switched it off (older settings documents have no value)
  advancePayment: { enabled: doc?.advancePayment?.enabled !== false },
  cashOnDelivery: {
    enabled: Boolean(doc?.cashOnDelivery?.enabled),
    maxOrderTotal: Number(doc?.cashOnDelivery?.maxOrderTotal) || 0,
  },
});

const getCheckoutSettings = async () =>
  toCheckout(await SiteSettings.findOne({ key: SETTINGS_KEY }).select('advancePayment cashOnDelivery').lean());

/** Returns null when cash on delivery may be used for this total, otherwise the reason. */
// Couriers collect cash only inside Pakistan
const COD_COUNTRY = 'Pakistan';

const cashOnDeliveryRefusal = (settings, total, country) => {
  const { enabled, maxOrderTotal } = settings.cashOnDelivery;
  if (!enabled) return 'Cash on delivery is not available right now';
  if (country && String(country).trim().toLowerCase() !== COD_COUNTRY.toLowerCase()) {
    return `Cash on delivery is available for addresses in ${COD_COUNTRY}`;
  }
  if (maxOrderTotal > 0 && total > maxOrderTotal) {
    return `Cash on delivery is available for orders up to PKR ${maxOrderTotal.toLocaleString('en-PK')}`;
  }
  return null;
};

/** Returns null when advance payment may be used, otherwise the reason. */
const advancePaymentRefusal = (settings) =>
  (settings.advancePayment.enabled ? null : 'Advance payment is not available right now');

/**
 * Checks an admin's change; returns { value } or { error }.
 * advancePayment is optional (unchanged when left out); at least one method must stay on.
 */
const parseCheckoutUpdate = (body = {}, current = toCheckout(null)) => {
  const advance = body.advancePayment;
  if (advance !== undefined && (typeof advance !== 'object' || advance === null || typeof advance.enabled !== 'boolean')) {
    return { error: 'advancePayment.enabled must be true or false' };
  }
  const advanceEnabled = advance ? advance.enabled : current.advancePayment.enabled;
  const cod = body.cashOnDelivery;
  if (!cod || typeof cod !== 'object') return { error: 'cashOnDelivery is required' };
  if (typeof cod.enabled !== 'boolean') return { error: 'cashOnDelivery.enabled must be true or false' };
  const limit = cod.maxOrderTotal === undefined || cod.maxOrderTotal === '' ? 0 : Number(cod.maxOrderTotal);
  if (!Number.isInteger(limit) || limit < 0 || limit > MAX_LIMIT) {
    return { error: 'The order limit must be a whole number of rupees, or 0 for no limit' };
  }
  if (!advanceEnabled && !cod.enabled) return { error: 'Keep at least one payment method switched on, or customers cannot order' };
  return { value: { advancePayment: { enabled: advanceEnabled }, cashOnDelivery: { enabled: cod.enabled, maxOrderTotal: limit } } };
};

const saveCheckoutSettings = async ({ advancePayment, cashOnDelivery }, adminId) => {
  const doc = await SiteSettings.findOneAndUpdate(
    { key: SETTINGS_KEY },
    { $set: { advancePayment, cashOnDelivery, ...(adminId ? { updatedBy: adminId } : {}) } },
    { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true }
  ).lean();
  return toCheckout(doc);
};

module.exports = { COD_COUNTRY, getCheckoutSettings, cashOnDeliveryRefusal, advancePaymentRefusal, parseCheckoutUpdate, saveCheckoutSettings, toCheckout };
