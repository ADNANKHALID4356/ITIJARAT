// Admin: review and decide customer return requests (mounted behind authenticateAdmin)
const express = require('express');
const { listReturns, decideReturn } = require('../controllers/returnController');

const router = express.Router();
router.get('/', listReturns);
router.patch('/:orderId', decideReturn);

module.exports = router;
