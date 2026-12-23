/**
 * Product reviews (mounted at /api/reviews).
 * Public: approved reviews. Logged-in customers: write/edit/delete their own.
 * Admin: approve, hide or delete any review.
 */
const express = require('express');
const mongoose = require('mongoose');
const Review = require('../models/Review');
const Product = require('../models/Product');
const User = require('../models/User');
const { authenticateToken, authenticateAdmin } = require('../middleware/auth');
const { refreshProductRating, hasReceivedProduct, publicName } = require('../services/reviewService');
const { invalidateStorefront } = require('../services/homepageCache');

const router = express.Router();
const PAGE_SIZE = 8;
const ADMIN_PAGE_SIZE = 20;
const STATUSES = ['pending', 'approved', 'hidden'];
const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  highest: { rating: -1, createdAt: -1, _id: -1 },
  lowest: { rating: 1, createdAt: -1, _id: -1 }
};

const validId = (name) => (req, res, next) =>
  mongoose.isValidObjectId(req.params[name])
    ? next()
    : res.status(400).json({ success: false, message: 'Invalid id' });

const pageOf = (req) => Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), 1000);

const ownView = (r) => r && {
  _id: r._id, rating: r.rating, title: r.title, comment: r.comment, status: r.status,
  verifiedPurchase: r.verifiedPurchase, createdAt: r.createdAt
};

/** Rating + caches only change when a review enters or leaves the public set. */
const publish = async (productId) => {
  await refreshProductRating(productId);
  await invalidateStorefront();
};

// ---------------------------------------------------------------- admin
router.get('/admin', authenticateAdmin, async (req, res, next) => {
  try {
    const status = STATUSES.includes(req.query.status) ? req.query.status : 'pending';
    const page = pageOf(req);
    const [reviews, counts] = await Promise.all([
      Review.find({ status })
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * ADMIN_PAGE_SIZE)
        .limit(ADMIN_PAGE_SIZE)
        .populate('product', 'title slug image')
        .populate('user', 'name firstName lastName email')
        .lean(),
      Review.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }])
    ]);
    const byStatus = Object.fromEntries(STATUSES.map((s) => [s, counts.find((c) => c._id === s)?.n || 0]));
    res.json({ success: true, reviews, counts: byStatus, page, pages: Math.max(1, Math.ceil(byStatus[status] / ADMIN_PAGE_SIZE)) });
  } catch (err) { next(err); }
});

router.put('/admin/:id', authenticateAdmin, validId('id'), async (req, res, next) => {
  try {
    const { status } = req.body || {};
    if (!STATUSES.includes(status)) return res.status(400).json({ success: false, message: 'Invalid status' });
    const review = await Review.findByIdAndUpdate(req.params.id, { $set: { status } }, { returnDocument: 'after' });
    if (!review) return res.status(404).json({ success: false, message: 'Review not found' });
    await publish(review.product);
    res.json({ success: true });
  } catch (err) { next(err); }
});

router.delete('/admin/:id', authenticateAdmin, validId('id'), async (req, res, next) => {
  try {
    const review = await Review.findByIdAndDelete(req.params.id);
    if (!review) return res.status(404).json({ success: false, message: 'Review not found' });
    await publish(review.product);
    res.json({ success: true });
  } catch (err) { next(err); }
});

// ---------------------------------------------------------------- public
router.get('/product/:productId', validId('productId'), async (req, res, next) => {
  try {
    const product = new mongoose.Types.ObjectId(req.params.productId);
    const page = pageOf(req);
    const sort = Object.hasOwn(SORTS, req.query.sort) ? SORTS[req.query.sort] : SORTS.newest;
    const [reviews, groups] = await Promise.all([
      Review.find({ product, status: 'approved' })
        .select('authorName rating title comment verifiedPurchase createdAt')
        .sort(sort).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
      Review.aggregate([
        { $match: { product, status: 'approved' } },
        { $group: { _id: '$rating', n: { $sum: 1 } } }
      ])
    ]);
    const distribution = Object.fromEntries([5, 4, 3, 2, 1].map((s) => [s, groups.find((g) => g._id === s)?.n || 0]));
    const count = groups.reduce((t, g) => t + g.n, 0);
    const total = groups.reduce((t, g) => t + g._id * g.n, 0);
    // Approvals must show up at once, so shared caches may not hold this.
    res.set({ 'Cache-Control': 'no-cache', 'CDN-Cache-Control': 'no-store' });
    res.json({
      success: true,
      summary: { average: count ? Math.round((total / count) * 10) / 10 : 0, count, distribution },
      reviews, page, pages: Math.max(1, Math.ceil(count / PAGE_SIZE))
    });
  } catch (err) { next(err); }
});

// ---------------------------------------------------------------- customer
router.get('/product/:productId/mine', authenticateToken, validId('productId'), async (req, res, next) => {
  try {
    const review = await Review.findOne({ product: req.params.productId, user: req.user.id }).lean();
    res.json({ success: true, review: ownView(review) || null });
  } catch (err) { next(err); }
});

// Create, or edit an existing review. An edit always goes back to moderation.
router.put('/product/:productId/mine', authenticateToken, validId('productId'), async (req, res, next) => {
  try {
    const { rating, title, comment } = req.body || {};
    if (!Number.isInteger(rating) || typeof comment !== 'string' || (title !== undefined && typeof title !== 'string')) {
      return res.status(400).json({ success: false, message: 'Please choose a star rating and write a short review' });
    }
    const [user, product] = await Promise.all([
      User.findById(req.user.id).select('name firstName lastName email'),
      Product.findOne({ _id: req.params.productId, isActive: { $ne: false } }).select('_id')
    ]);
    // Vendor accounts have tokens too, but only customers can review.
    if (!user) return res.status(403).json({ success: false, message: 'Please log in with a customer account to review' });
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    let review = await Review.findOne({ product: product._id, user: user._id });
    const wasPublic = review?.status === 'approved';
    if (!review) review = new Review({ product: product._id, user: user._id });
    review.set({
      rating, comment, title: title || '', status: 'pending',
      authorName: publicName(user),
      verifiedPurchase: await hasReceivedProduct(user.email, product._id)
    });
    await review.save();
    if (wasPublic) await publish(product._id);
    res.status(201).json({ success: true, review: ownView(review) });
  } catch (err) {
    if (err.name === 'ValidationError') {
      return res.status(400).json({ success: false, message: Object.values(err.errors)[0].message });
    }
    if (err.code === 11000) return res.status(409).json({ success: false, message: 'You have already reviewed this product' });
    next(err);
  }
});

router.delete('/product/:productId/mine', authenticateToken, validId('productId'), async (req, res, next) => {
  try {
    const review = await Review.findOneAndDelete({ product: req.params.productId, user: req.user.id });
    if (!review) return res.status(404).json({ success: false, message: 'Review not found' });
    if (review.status === 'approved') await publish(review.product);
    res.json({ success: true });
  } catch (err) { next(err); }
});

module.exports = router;
