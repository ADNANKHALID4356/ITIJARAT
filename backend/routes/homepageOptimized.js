const express = require('express');
const router = express.Router();
const HomepageBanner = require('../models/HomepageBanner');
const HeroCard = require('../models/HeroCard');
const HomepageCategory = require('../models/HomepageCategory');
const HomepageStaticCategory = require('../models/HomepageStaticCategory');
const PremiumProducts = require('../models/PremiumProducts');
const FeaturedProducts = require('../models/FeaturedProducts');
const Product = require('../models/Product');
const Review = require('../models/Review');
const cacheService = require('../services/cacheService');
const authAdmin = require('../middleware/authAdmin');
const { loadHomepageCards } = require('../services/homepageCards');
const { getStorefrontVersion } = require('../services/storefrontVersion');
const { categoryUrl } = require('../utils/categoryUrl');
const { invalidateStorefront } = require('../services/homepageCache');
const { getBestSellers } = require('../services/bestSellers');
const { CARD_FIELDS, PUBLIC_PRODUCT, getOptimizedImagePaths, withCardImage } = require('../services/productCards');

// Cache duration: 1 hour for homepage data (changes infrequently)
const HOMEPAGE_CACHE_TTL = 3600;

const ROW_SIZE = 12;
const shorten = (text = '', max = 180) => (text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, '')}…`);

/**
 * GET /api/homepage/all-data
 * 
 * Single optimized endpoint that fetches ALL homepage data in parallel
 * Reduces 6-7 sequential API calls to 1 parallel request
 * 
 * Performance improvements:
 * - Parallel database queries (vs sequential)
 * - Field selection (only needed fields)
 * - Lean queries (plain objects, not mongoose docs)
 * - Server-side caching (1 hour)
 * - Combined response (1 HTTP request)
 */
// A hero card linked to a category follows the category's current name, so a
// rename keeps the link working; if the category was deleted the card has no link.
// Cards without a category keep their custom link.
const heroCardLink = (card) => {
  const linked = card.subCategory ?? card.category; // populated, null (deleted) or undefined (none)
  if (linked === undefined) return card.link || '';
  return linked?.name ? categoryUrl(linked.name) : '';
};

// The server keeps one cached copy, whatever ?v= says (services/homepageCache.js
// drops it on every change), so made-up versions cannot fill the cache.
const versionedCaching = async (req, res, next) => {
  const asked = Number(req.query.v);
  const current = asked ? await getStorefrontVersion() : 0;
  // ?v=<current version>: this address only ever holds this content, so Cloudflare
  // and browsers may keep it. Anything else (no or old version): short lifetimes.
  res.set(asked && asked === current
    ? { 'Cache-Control': 'public, max-age=86400', 'CDN-Cache-Control': 'public, max-age=86400', 'Vary': 'Accept-Encoding' }
    : { 'Cache-Control': 'public, max-age=30, must-revalidate', 'CDN-Cache-Control': 'public, max-age=60', 'Vary': 'Accept-Encoding' });
  next();
};

router.get('/all-data', versionedCaching, cacheService.middleware(HOMEPAGE_CACHE_TTL, { key: 'cache:/api/homepage/all-data' }), async (req, res) => {
  try {
    // Cache lifetimes are set by versionedCaching above (see services/storefrontVersion.js).
    
    console.log('🚀 Fetching all homepage data (parallel queries)...');
    const startTime = Date.now();

    // Execute all database queries in PARALLEL for maximum speed
    const [
      bannerData,
      categories,
      staticCategories,
      premiumProducts,
      featuredProducts,
      newArrivals,
      heroCards,
      bestSellers,
      reviews,
      homepageCards
    ] = await Promise.all([
      // 1. Hero Banner Slides
      HomepageBanner.findOne()
        .select('slides')
        .lean(), // Use lean() for better performance (plain JS objects)

      // 2. Category Carousel
      HomepageCategory.find()
        .select('name imageUrl displayOrder description categoryId')
        .populate('categoryId', 'name slug')
        .sort({ displayOrder: 1 })
        .limit(20)
        .lean(),

      // 3. Static Category Sections (Amazon-style displays)
      HomepageStaticCategory.find()
        .select('category selectedProducts displayOrder')
        .populate('category', 'name slug')
        .populate({
          path: 'selectedProducts',
          match: PUBLIC_PRODUCT,
          select: CARD_FIELDS
        })
        .sort({ displayOrder: 1 })
        .limit(4)
        .lean(),

      // 4. Premium Products
      PremiumProducts.findOne()
        .select('products')
        .populate({
          path: 'products',
          match: PUBLIC_PRODUCT,
          select: CARD_FIELDS
        })
        .lean(),

      // 5. Featured Products
      FeaturedProducts.findOne()
        .select('products layoutConfig')
        .populate({
          path: 'products',
          match: PUBLIC_PRODUCT,
          select: `${CARD_FIELDS} description`
        })
        .lean(),

      // 6. New Arrivals (Latest 20 products) - Phase 5: Reduced to 12 for faster load
      // Include products with approvalStatus 'approved' OR undefined (for legacy products)
      Product.find(PUBLIC_PRODUCT)
        .select(CARD_FIELDS)
        .sort({ createdAt: -1 })
        .limit(12) // Phase 5: Reduced from 20 to 12
        .lean(),

      // 7. Hero cards (3:4 card carousel at the top of the page)
      HeroCard.find({ isActive: true })
        .select('heading image link category subCategory')
        .populate('category', 'name')
        .populate('subCategory', 'name')
        .sort({ displayOrder: 1, createdAt: 1 })
        .limit(20)
        .lean(),

      // 8. Best sellers: real sales, plus the admin's picks
      getBestSellers({ limit: ROW_SIZE, select: CARD_FIELDS, filter: PUBLIC_PRODUCT }),

      // 9. Latest approved reviews, whatever their rating
      Review.find({ status: 'approved' })
        .select('authorName rating title comment verifiedPurchase createdAt product')
        .populate({ path: 'product', match: PUBLIC_PRODUCT, select: 'title slug image' })
        .sort({ createdAt: -1 })
        .limit(ROW_SIZE)
        .lean(),

      // 10. Category cards below the hero (also served alone at /api/homepage/cards)
      loadHomepageCards()
    ]);

    // Category rows show the admin's picks first, then fill up from the same
    // category so a row never ends half empty.
    const sectionIds = staticCategories.map((s) => s.category?._id).filter(Boolean);
    const fillers = sectionIds.length
      ? await Product.find({ ...PUBLIC_PRODUCT, category: { $in: sectionIds } })
        .select(`${CARD_FIELDS} category`)
        .sort({ rating: -1, createdAt: -1 })
        .limit(200)
        .lean()
      : [];
    const fillSection = (section) => {
      const picks = (section.selectedProducts || []).filter(Boolean);
      const seen = new Set(picks.map((p) => String(p._id)));
      const id = String(section.category?._id);
      const extra = fillers.filter((p) => !seen.has(String(p._id)) && (p.category || []).some((c) => String(c) === id));
      return [...picks, ...extra].slice(0, ROW_SIZE).map(({ category, ...p }) => p);
    };

    const queryTime = Date.now() - startTime;
    console.log(`✅ All homepage queries completed in ${queryTime}ms`);

    const addImagePaths = (product) => (product ? withCardImage(product) : null);

    // Helper function to add image prefix (banner/category images)
    const addBannerImagePath = (imagePath) => {
      if (!imagePath) return null;
      if (imagePath.startsWith('/uploads/')) return imagePath;
      if (imagePath.startsWith('uploads/')) return `/${imagePath}`;
      return `/uploads/banner-slides/${imagePath}`;
    };

    const addCategoryImagePath = (imagePath) => {
      if (!imagePath) return null;
      if (imagePath.startsWith('/uploads/')) return imagePath;
      if (imagePath.startsWith('uploads/')) return `/${imagePath}`;
      
      const fullPath = `/uploads/homepage-categories/${imagePath}`;
      
      // Check if file exists, if not try to find a matching file with same timestamp
      const fs = require('fs');
      const uploadsDir = path.join(__dirname, '..', 'uploads', 'homepage-categories');
      const filename = path.basename(fullPath);
      const absolutePath = path.join(uploadsDir, filename);
      
      // If file doesn't exist, try to find a similar file (same timestamp)
      if (!fs.existsSync(absolutePath)) {
        const timestamp = filename.match(/category-(\d+)/)?.[1];
        if (timestamp) {
          try {
            const files = fs.readdirSync(uploadsDir);
            // Find any file with the same timestamp (could be .webp, .jpeg, etc.)
            const matchingFile = files.find(f => 
              f.includes(`category-${timestamp}`) && 
              !f.includes('-300w') && 
              !f.includes('-600w') &&
              /\.(jpg|jpeg|png|webp)$/i.test(f)
            );
            if (matchingFile) {
              return `/uploads/homepage-categories/${matchingFile}`;
            }
          } catch (err) {
            console.error(`Error finding matching file for ${filename}:`, err);
          }
        }
      }
      
      return fullPath;
    };

    // Construct optimized response
    const responseData = {
      homepageCards,

      heroCards: (heroCards || []).map(card => ({
        _id: card._id,
        heading: card.heading,
        link: heroCardLink(card),
        image: card.image,
        optimizedImage: getOptimizedImagePaths(card.image)
      })),

      // Banner slides (active only, sorted by order)
      banners: (bannerData?.slides || [])
        .filter(slide => slide.isActive !== false)
        .sort((a, b) => (a.order || 0) - (b.order || 0))
        .map(slide => {
          const rawImage = slide.imageFilename || slide.image;
          const bannerImgPath = addBannerImagePath(rawImage);
          return {
            _id: slide._id,
            title: slide.title || '',
            subtitle: slide.subtitle || '',
            buttonText: slide.buttonText || '',
            linkUrl: slide.linkUrl || '',
            image: bannerImgPath,
            imageFilename: rawImage || '',
            optimizedMainImage: getOptimizedImagePaths(bannerImgPath),
            isActive: slide.isActive !== false,
            order: slide.order || 0,
            category: slide.category,
            primaryProduct: slide.primaryProduct ? addImagePaths(slide.primaryProduct) : null,
            secondaryProducts: (slide.secondaryProducts || []).map(addImagePaths)
          };
        }),

      // Category carousel
      categories: categories.map(cat => {
        const imagePath = addCategoryImagePath(cat.imageUrl);
        return {
          _id: cat._id,
          name: cat.name || cat.categoryId?.name,
          imageUrl: imagePath,
          optimizedMainImage: getOptimizedImagePaths(imagePath),
          displayOrder: cat.displayOrder,
          description: cat.description
        };
      }),

      // Static category sections
      staticCategories: staticCategories.map(section => ({
        _id: section._id,
        category: section.category,
        selectedProducts: fillSection(section).map(addImagePaths),
        displayOrder: section.displayOrder
      })),

      // Reviews of products that are still on sale
      reviews: reviews.filter((r) => r.product).map((r) => ({ ...r, product: addImagePaths(r.product) })),

      // Special products
      specialProducts: {
        // In the order arranged in the admin panel
        premium: (premiumProducts?.products || []).filter(Boolean).map(addImagePaths),
        bestSellers: bestSellers.map(addImagePaths),
        featured: (() => {
          if (!featuredProducts?.products || featuredProducts.products.length === 0) return [];
          const layoutMap = new Map();
          if (Array.isArray(featuredProducts.layoutConfig)) {
            featuredProducts.layoutConfig.forEach(cfg => {
              if (cfg && cfg.productId) {
                layoutMap.set(cfg.productId.toString(), cfg);
              }
            });
          }
          // The large featured product shows a short summary
          const valid = featuredProducts.products.filter(p => p && p._id).map(({ description, ...p }) => ({ ...p, summary: shorten(description) }));
          if (layoutMap.size > 0) {
            valid.sort((a, b) => {
              const orderA = layoutMap.get(a._id.toString())?.order ?? 999;
              const orderB = layoutMap.get(b._id.toString())?.order ?? 999;
              return orderA - orderB;
            });
            return valid.map(p => {
              const mapped = addImagePaths(p);
              const cfg = layoutMap.get(p._id.toString());
              mapped.slotSize = cfg?.slotSize || 'small';
              mapped.order = cfg?.order !== undefined ? cfg.order : 0;
              return mapped;
            });
          } else {
            // Legacy default fallback: reverse so newest first, 1st = hero, rest = small
            const reversed = [...valid].reverse();
            return reversed.map((p, idx) => {
              const mapped = addImagePaths(p);
              mapped.slotSize = idx === 0 ? 'hero' : 'small';
              mapped.order = idx;
              return mapped;
            });
          }
        })(),
        featuredLayoutConfig: featuredProducts?.layoutConfig || [],
        newArrivals: (newArrivals || []).map(addImagePaths)
      },

      // Metadata
      meta: {
        cached: false, // Will be true if served from cache
        queryTime: `${queryTime}ms`,
        timestamp: new Date().toISOString()
      }
    };

    console.log('📊 Homepage data stats:', {
      banners: responseData.banners.length,
      categories: responseData.categories.length,
      staticCategories: responseData.staticCategories.length,
      premium: responseData.specialProducts.premium.length,
      featured: responseData.specialProducts.featured.length,
      newArrivals: responseData.specialProducts.newArrivals.length,
      queryTime: `${queryTime}ms`
    });

    res.json(responseData);

  } catch (error) {
    console.error('❌ Error fetching homepage data:', error);
    res.status(500).json({
      error: 'Failed to load homepage data',
      message: error.message
    });
  }
});

/**
 * POST /api/homepage/clear-cache
 * Admin endpoint to manually clear homepage cache
 */
router.post('/clear-cache', authAdmin, async (req, res) => {
  try {
    await invalidateStorefront();
    console.log('✅ Homepage cache cleared successfully');
    res.json({
      success: true,
      message: 'Homepage cache cleared successfully'
    });
  } catch (error) {
    console.error('❌ Error clearing cache:', error);
    res.status(500).json({
      error: 'Failed to clear cache',
      message: error.message
    });
  }
});

/**
 * GET /api/homepage/cache-status
 * Check if homepage data is cached
 */
router.get('/cache-status', async (req, res) => {
  try {
    const cacheKey = 'cache:/api/homepage/all-data';
    const cached = await cacheService.get(cacheKey);
    
    res.json({
      isCached: !!cached,
      cacheKey: cacheKey,
      ttl: cached ? 'Active' : 'Not cached'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
