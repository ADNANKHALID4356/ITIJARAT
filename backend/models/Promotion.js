const mongoose = require('mongoose');

/**
 * A discount campaign set by an admin. services/promotions.js applies the
 * best live campaign to each product and restores prices when it ends.
 */
const promotionSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  type: { type: String, enum: ['percent', 'fixed'], required: true },
  // percent: 1–90; fixed: rupees off each item
  value: { type: Number, required: true, min: 1 },
  appliesTo: { type: String, enum: ['all', 'categories', 'products'], required: true },
  categories: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Category' }],
  products: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
  // Seller-listed products are left alone unless the admin opts in
  includeVendorProducts: { type: Boolean, default: false },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  isActive: { type: Boolean, default: true },
  createdBy: { type: String },
}, { timestamps: true });

promotionSchema.index({ isActive: 1, startsAt: 1, endsAt: 1 });

promotionSchema.pre('validate', function () {
  if (this.type === 'percent' && this.value > 90) this.invalidate('value', 'A percentage discount can be at most 90%');
  if (this.endsAt && this.startsAt && this.endsAt <= this.startsAt) this.invalidate('endsAt', 'The end must be after the start');
  if (this.appliesTo === 'categories' && !this.categories?.length) this.invalidate('categories', 'Choose at least one category');
  if (this.appliesTo === 'products' && !this.products?.length) this.invalidate('products', 'Choose at least one product');
});

module.exports = mongoose.model('Promotion', promotionSchema);
