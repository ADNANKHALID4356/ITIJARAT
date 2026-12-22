/**
 * Admin discount campaigns. Prices change through services/promotions.js only.
 */
const mongoose = require('mongoose');
const Promotion = require('../models/Promotion');
const Product = require('../models/Product');
const { statusOf, syncPromotions, matches } = require('../services/promotions');

const FIELDS = ['name', 'type', 'value', 'appliesTo', 'categories', 'products', 'includeVendorProducts', 'startsAt', 'endsAt', 'isActive'];

const pick = (body = {}) => {
  const out = {};
  for (const k of FIELDS) if (body[k] !== undefined) out[k] = body[k];
  if (out.value !== undefined) out.value = Number(out.value);
  for (const k of ['categories', 'products']) {
    if (out[k] !== undefined) out[k] = (Array.isArray(out[k]) ? out[k] : []).filter((id) => mongoose.isValidObjectId(id));
  }
  // Keep only the list the scope uses
  if (out.appliesTo && out.appliesTo !== 'categories') out.categories = [];
  if (out.appliesTo && out.appliesTo !== 'products') out.products = [];
  return out;
};

const validationMessage = (err) => (err.name === 'ValidationError'
  ? Object.values(err.errors).map((e) => e.message).join('. ')
  : null);

const withStats = async (promos) => {
  const counts = await Product.aggregate([
    { $match: { 'promotion.campaign': { $in: promos.map((p) => p._id) } } },
    { $group: { _id: '$promotion.campaign', n: { $sum: 1 } } },
  ]);
  const byId = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  return promos.map((p) => ({ ...p, status: statusOf(p), productsOnSale: byId[String(p._id)] || 0 }));
};

const listPromotions = async (req, res) => {
  try {
    const promos = await Promotion.find().sort({ endsAt: -1 }).limit(200)
      .populate('categories', 'name').populate('products', 'title price').lean();
    return res.json({ success: true, data: await withStats(promos) });
  } catch (err) {
    console.error('List promotions failed:', err.message);
    return res.status(500).json({ success: false, message: 'Could not load discounts' });
  }
};

/** How many products a draft would apply to (before saving). */
const previewPromotion = async (req, res) => {
  try {
    const draft = { includeVendorProducts: false, ...pick(req.body) };
    const products = await Product.find({ isActive: { $ne: false } }).select('vendor category mainCategory subCategory').lean();
    return res.json({ success: true, data: { products: products.filter((p) => matches(draft, p)).length } });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Could not preview' });
  }
};

const save = async (req, res, promo, status) => {
  try {
    await promo.validate();
    await promo.save();
    const sync = await syncPromotions();
    const [data] = await withStats([promo.toObject()]);
    return res.status(status).json({ success: true, data, sync });
  } catch (err) {
    const message = validationMessage(err);
    if (message) return res.status(400).json({ success: false, message });
    console.error('Save promotion failed:', err.message);
    return res.status(500).json({ success: false, message: 'Could not save the discount' });
  }
};

const createPromotion = (req, res) =>
  save(req, res, new Promotion({ ...pick(req.body), createdBy: req.user?.email || 'admin' }), 201);

const updatePromotion = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid discount' });
  const promo = await Promotion.findById(req.params.id);
  if (!promo) return res.status(404).json({ success: false, message: 'Discount not found' });
  promo.set(pick(req.body));
  return save(req, res, promo, 200);
};

const deletePromotion = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid discount' });
    const gone = await Promotion.findByIdAndDelete(req.params.id);
    if (!gone) return res.status(404).json({ success: false, message: 'Discount not found' });
    const sync = await syncPromotions(); // restores regular prices
    return res.json({ success: true, message: 'Discount deleted; regular prices restored', sync });
  } catch (err) {
    console.error('Delete promotion failed:', err.message);
    return res.status(500).json({ success: false, message: 'Could not delete the discount' });
  }
};

module.exports = { listPromotions, previewPromotion, createPromotion, updatePromotion, deletePromotion };
