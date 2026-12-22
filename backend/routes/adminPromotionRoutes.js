// Admin discount campaigns (mounted behind authenticateAdmin)
const express = require('express');
const c = require('../controllers/promotionController');

const router = express.Router();
router.get('/', c.listPromotions);
router.post('/preview', c.previewPromotion);
router.post('/', c.createPromotion);
router.put('/:id', c.updatePromotion);
router.delete('/:id', c.deletePromotion);

module.exports = router;
