const mongoose = require('mongoose');

/**
 * A shopper's request to hear about one product once: when it is back in
 * stock, or when its price drops below what they saw. An alert is sent at
 * most once (active turns false) and expires after six months unsent.
 */
const productAlertSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
  type: { type: String, enum: ['back_in_stock', 'price_drop'], required: true },
  // price_drop: the price the shopper saw when they signed up
  targetPrice: { type: Number, min: 0 },
  // random value for the unsubscribe link; never returned by the API
  token: { type: String, required: true, select: false },
  active: { type: Boolean, default: true },
  notifiedAt: { type: Date, default: null },
  expiresAt: { type: Date, default: () => new Date(Date.now() + 180 * 864e5) },
}, { timestamps: true });

// one waiting alert per shopper, product and kind
productAlertSchema.index({ product: 1, email: 1, type: 1 }, { unique: true, partialFilterExpression: { active: true } });
productAlertSchema.index({ active: 1, product: 1 });
productAlertSchema.index({ token: 1 });
productAlertSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.models.ProductAlert || mongoose.model('ProductAlert', productAlertSchema);
