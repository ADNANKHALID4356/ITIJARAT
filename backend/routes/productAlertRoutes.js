const express = require('express');
const { subscribe, unsubscribe, AlertError } = require('../services/productAlerts');

const router = express.Router();

const fail = (res, err) => {
  if (err instanceof AlertError) return res.status(err.status).json({ success: false, message: err.message });
  console.error('Product alert request failed:', err.message);
  return res.status(500).json({ success: false, message: 'Could not save that right now. Please try again.' });
};

// POST /api/product-alerts  { productId, email, type: back_in_stock | price_drop }
router.post('/', async (req, res) => {
  try {
    const { productId, email, type } = req.body || {};
    await subscribe({ productId, email, type });
    res.status(201).json({ success: true });
  } catch (err) { fail(res, err); }
});

// POST /api/product-alerts/unsubscribe  { token }  (POST so link scanners cannot trigger it)
router.post('/unsubscribe', async (req, res) => {
  try {
    await unsubscribe(req.body?.token);
    res.json({ success: true });
  } catch (err) { fail(res, err); }
});

module.exports = router;
