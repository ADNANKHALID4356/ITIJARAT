/** Best sellers list for customers, and the admin picks behind it (mounted at /api/special/best-sellers). */
const express = require('express');
const mongoose = require('mongoose');
const BestSellerPicks = require('../models/BestSellerPicks');
const { authenticateAdmin } = require('../middleware/auth');
const { invalidateStorefront } = require('../services/homepageCache');
const { getBestSellers } = require('../services/bestSellers');
const { CARD_FIELDS, PUBLIC_PRODUCT, withCardImage } = require('../services/productCards');

const router = express.Router();
const MAX_PICKS = 12;
const LIST_SIZE = 48;

const loadPicks = async () => {
  const doc = await BestSellerPicks.findOne()
    .populate({ path: 'products', select: 'title price image images slug stock category' }).lean();
  return (doc?.products || []).filter(Boolean);
};

// Public: everything behind "See all" on the homepage
router.get('/list', async (req, res, next) => {
  try {
    const products = await getBestSellers({ limit: LIST_SIZE, select: CARD_FIELDS, filter: PUBLIC_PRODUCT });
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ products: products.map(withCardImage) });
  } catch (err) { next(err); }
});

router.get('/', authenticateAdmin, async (req, res, next) => {
  try { res.json(await loadPicks()); } catch (err) { next(err); }
});

router.put('/', authenticateAdmin, async (req, res, next) => {
  try {
    const { productIds } = req.body || {};
    if (!Array.isArray(productIds) || !productIds.every((id) => typeof id === 'string' && mongoose.isValidObjectId(id))) {
      return res.status(400).json({ message: 'productIds must be a list of product ids' });
    }
    if (productIds.length > MAX_PICKS) return res.status(400).json({ message: `You can pick at most ${MAX_PICKS} products` });
    await BestSellerPicks.findOneAndUpdate({}, { $set: { products: [...new Set(productIds)] } }, { upsert: true });
    await invalidateStorefront();
    res.json(await loadPicks());
  } catch (err) { next(err); }
});

module.exports = router;
