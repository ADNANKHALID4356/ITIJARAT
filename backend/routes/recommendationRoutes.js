/** Product suggestions for the product page, cart panel and checkout (mounted at /api/recommendations). */
const express = require('express');
const mongoose = require('mongoose');
const { forProduct, forCart } = require('../services/recommendations');

const router = express.Router();
const MAX_CART_IDS = 50;
const LIMIT = 6;

router.get('/product/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid product id' });
    const result = await forProduct(req.params.id);
    if (!result) return res.status(404).json({ message: 'Product not found' });
    res.set('Cache-Control', 'public, max-age=300');
    res.json(result);
  } catch (err) { next(err); }
});

router.get('/cart', async (req, res, next) => {
  try {
    const ids = [...new Set(String(req.query.ids || '').split(',').filter(Boolean))].slice(0, MAX_CART_IDS);
    if (!ids.length || !ids.every((id) => /^[0-9a-f]{24}$/i.test(id))) {
      return res.status(400).json({ message: 'ids must be a list of product ids' });
    }
    res.set('Cache-Control', 'private, max-age=60');
    res.json({ products: await forCart(ids, LIMIT) });
  } catch (err) { next(err); }
});

module.exports = router;
