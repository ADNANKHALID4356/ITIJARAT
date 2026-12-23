const express = require('express');
const { search, TYPES } = require('../services/search');

const router = express.Router();

/**
 * GET /api/search?q=wooden%20vase&type=all&limit=10
 * Best matches across products, categories, wholesale suppliers, used items
 * and property, with counts per type for the results page tabs.
 */
router.get('/', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const type = TYPES.includes(req.query.type) ? req.query.type : 'all';
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 60);
  try {
    const data = await search(q, { type, limit });
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ success: true, ...data });
  } catch (error) {
    console.error('Search failed:', error.message);
    res.status(500).json({ success: false, message: 'Search is unavailable right now' });
  }
});

module.exports = router;
