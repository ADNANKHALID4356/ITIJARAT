/**
 * Admin API for homepage hero cards (mounted at /api/homepage/hero-cards).
 *
 * The public storefront does not call this router: active cards are included
 * in the cached GET /api/homepage/all-data response. Every write here clears
 * that cache (server + Cloudflare) so changes appear immediately.
 */
const express = require('express');
const multer = require('multer');
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');

const HeroCard = require('../models/HeroCard');
const Category = require('../models/Category');
const { categoryUrl } = require('../utils/categoryUrl');
const authAdmin = require('../middleware/authAdmin');
const { safeImageFilter } = require('../middleware/uploadGuard');
const { optimizeUploadedImages } = require('../middleware/imageOptimization');
const { invalidateStorefront } = require('../services/homepageCache');

const router = express.Router();

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'hero-cards');
const PUBLIC_PREFIX = '/uploads/hero-cards/';
const MAX_CARDS = 20;
const MAX_FILE_BYTES = 8 * 1024 * 1024;

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `hero-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
    }
  }),
  fileFilter: safeImageFilter,
  limits: { fileSize: MAX_FILE_BYTES, files: 1 }
});

// Run multer and turn its errors into clear 4xx responses for the admin form.
const acceptImage = (req, res, next) => {
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ success: false, message: 'Image must be 8 MB or smaller' });
    }
    return res.status(err.status || 400).json({ success: false, message: err.message || 'Invalid upload' });
  });
};

// Card images are portraits shown at most ~400px wide (800px on retina).
const optimizeImage = optimizeUploadedImages({
  quality: 82,
  maxWidth: 1600,
  maxHeight: 2400,
  generateWebP: true,
  generateAVIF: true,
  generateResponsive: true,
  responsiveSizes: [300, 600, 1200]
});

const unlinkQuietly = (file, retry = true) => {
  fs.unlink(file, (err) => {
    if (!err || err.code === 'ENOENT') return;
    // Windows: sharp can briefly hold a handle on a file it just processed.
    if (retry && (err.code === 'EBUSY' || err.code === 'EPERM')) {
      setTimeout(() => unlinkQuietly(file, false), 3000).unref();
      return;
    }
    console.error('Hero card image cleanup failed:', err.message);
  });
};

/** Remove an uploaded image together with every generated variant. */
const removeImageFiles = (publicPath) => {
  if (!publicPath || !publicPath.startsWith(PUBLIC_PREFIX)) return;
  const base = path.basename(publicPath, path.extname(publicPath));
  if (!/^hero-\d+-\d+$/.test(base)) return; // never glob outside our own naming scheme
  // Flush libvips' operation cache so it releases open handles (Windows locks open files).
  sharp.cache(false);
  sharp.cache(true);
  let files = [];
  try {
    files = fs.readdirSync(UPLOAD_DIR);
  } catch (err) {
    console.error('Hero card image cleanup failed:', err.message);
    return;
  }
  for (const file of files) {
    if (file.startsWith(`${base}.`) || file.startsWith(`${base}-`)) {
      unlinkQuietly(path.join(UPLOAD_DIR, file));
    }
  }
};

const discardUpload = (req) => {
  if (req.file) removeImageFiles(PUBLIC_PREFIX + req.file.filename);
};

const invalidateHomepage = invalidateStorefront; // server cache, storefront version, Cloudflare

class CardInputError extends Error {}

/**
 * Category link from the form: category ("" = none) and optional subCategory,
 * which must belong to that category. Returns the fields to set and unset,
 * or null when the request does not mention a category (e.g. show/hide).
 */
const categoryFields = async (body) => {
  if (body.category === undefined) return null;
  const categoryId = typeof body.category === 'string' ? body.category.trim() : '';
  const subCategoryId = typeof body.subCategory === 'string' ? body.subCategory.trim() : '';
  if (!categoryId) {
    if (subCategoryId) throw new CardInputError('Choose a category before a subcategory');
    return { set: {}, unset: { category: 1, subCategory: 1 } };
  }
  if (!mongoose.isValidObjectId(categoryId)) throw new CardInputError('Unknown category');
  const category = await Category.findById(categoryId).select('name parentCategory').lean();
  if (!category || category.parentCategory) throw new CardInputError('Choose a main category');
  if (!subCategoryId) {
    return { set: { category: category._id, link: categoryUrl(category.name) }, unset: { subCategory: 1 } };
  }
  if (!mongoose.isValidObjectId(subCategoryId)) throw new CardInputError('Unknown subcategory');
  const sub = await Category.findById(subCategoryId).select('name parentCategory').lean();
  if (!sub || String(sub.parentCategory) !== String(category._id)) {
    throw new CardInputError('That subcategory does not belong to the chosen category');
  }
  return { set: { category: category._id, subCategory: sub._id, link: categoryUrl(sub.name) }, unset: {} };
};

const applyCategory = (card, fields) => {
  if (!fields) return;
  Object.keys(fields.unset).forEach((key) => { card[key] = undefined; });
  card.set(fields.set);
};

const parseBool = (value, fallback) => {
  if (value === undefined) return fallback;
  return value === true || value === 'true' || value === '1' || value === 'on';
};

const pickFields = (body) => {
  const fields = {};
  if (typeof body.heading === 'string') fields.heading = body.heading.trim();
  if (typeof body.link === 'string') fields.link = body.link.trim();
  if (body.isActive !== undefined) fields.isActive = parseBool(body.isActive, true);
  return fields;
};

const sendValidationError = (res, err) => {
  const message = Object.values(err.errors || {})[0]?.message || 'Invalid card data';
  return res.status(400).json({ success: false, message });
};

const validId = (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid card id' });
  }
  return next();
};

// GET / - all cards (including hidden ones) for the admin screen.
router.get('/', authAdmin, async (req, res, next) => {
  try {
    const cards = await HeroCard.find().sort({ displayOrder: 1, createdAt: 1 }).lean();
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, cards });
  } catch (err) {
    next(err);
  }
});

// POST / - create a card (multipart: image, heading, link?, isActive?).
router.post('/', authAdmin, acceptImage, async (req, res, next) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'Please choose an image' });
  }
  try {
    if ((await HeroCard.countDocuments()) >= MAX_CARDS) {
      discardUpload(req);
      return res.status(400).json({ success: false, message: `You can have at most ${MAX_CARDS} hero cards` });
    }
    const linkFields = await categoryFields(req.body);
    await new Promise((resolve, reject) => optimizeImage(req, res, (e) => (e ? reject(e) : resolve())));

    const last = await HeroCard.findOne().sort({ displayOrder: -1 }).select('displayOrder').lean();
    const card = new HeroCard({
      ...pickFields(req.body),
      image: PUBLIC_PREFIX + req.file.filename,
      displayOrder: last ? last.displayOrder + 1 : 0
    });
    applyCategory(card, linkFields);
    await card.save();
    await invalidateHomepage();
    res.status(201).json({ success: true, card });
  } catch (err) {
    discardUpload(req);
    if (err instanceof CardInputError) return res.status(400).json({ success: false, message: err.message });
    if (err.name === 'ValidationError') return sendValidationError(res, err);
    next(err);
  }
});

// PUT /reorder - body { orderedIds: [id, ...] } in the new display order.
router.put('/reorder', authAdmin, async (req, res, next) => {
  const { orderedIds } = req.body || {};
  if (!Array.isArray(orderedIds) || orderedIds.length > MAX_CARDS || !orderedIds.every(mongoose.isValidObjectId)) {
    return res.status(400).json({ success: false, message: 'orderedIds must be a list of card ids' });
  }
  try {
    await HeroCard.bulkWrite(
      orderedIds.map((id, index) => ({
        updateOne: { filter: { _id: id }, update: { $set: { displayOrder: index } } }
      }))
    );
    await invalidateHomepage();
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// PUT /:id - update heading/link/isActive, optionally replacing the image.
router.put('/:id', authAdmin, validId, acceptImage, async (req, res, next) => {
  try {
    const card = await HeroCard.findById(req.params.id);
    if (!card) {
      discardUpload(req);
      return res.status(404).json({ success: false, message: 'Card not found' });
    }

    const linkFields = await categoryFields(req.body);
    const previousImage = card.image;
    if (req.file) {
      await new Promise((resolve, reject) => optimizeImage(req, res, (e) => (e ? reject(e) : resolve())));
      card.image = PUBLIC_PREFIX + req.file.filename;
    }
    card.set(pickFields(req.body));
    applyCategory(card, linkFields); // after pickFields: a category decides the link
    await card.save();

    if (req.file && previousImage !== card.image) removeImageFiles(previousImage);
    await invalidateHomepage();
    res.json({ success: true, card });
  } catch (err) {
    discardUpload(req);
    if (err instanceof CardInputError) return res.status(400).json({ success: false, message: err.message });
    if (err.name === 'ValidationError') return sendValidationError(res, err);
    next(err);
  }
});

// DELETE /:id
router.delete('/:id', authAdmin, validId, async (req, res, next) => {
  try {
    const card = await HeroCard.findByIdAndDelete(req.params.id);
    if (!card) return res.status(404).json({ success: false, message: 'Card not found' });
    removeImageFiles(card.image);
    await invalidateHomepage();
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
