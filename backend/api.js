// International Tijarat API server
// Load environment first so every module below sees the configured values.
require('dotenv').config();

// Logs: personal data and secrets are masked everywhere, and in production
// only warnings and errors are written (LOG_LEVEL=info or debug for more).
// Crashes and unhandled promise rejections are reported (see services/errorReporter.js).
require('./utils/logRedaction').installLogging();
const { reportError, installProcessHandlers } = require('./services/errorReporter');
installProcessHandlers();

const express = require('express');
const path = require('path');
const fs = require('fs');
const cacheService = require('./services/cacheService');
const { purgeCloudflareUrls } = require('./services/cloudflarePurge');

// Custom optimized middleware
const compressionMiddleware = require('./middleware/compression');
const cacheHeaders = require('./middleware/cacheHeaders');

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// Auth middleware
const { authenticateToken, authenticateAdmin } = require('./middleware/auth');

// Upload middleware
const { uploadMultipleProductImages } = require('./middleware/uploadMiddleware');

// Routes
const bannerRoutes = require('./routes/bannerRoutes');
const homepageCardRoutes = require('./routes/homepageCardRoutes');

// Models
const FeaturedProducts = require('./models/FeaturedProducts');
const HomepageBanner = require('./models/HomepageBanner');
const PremiumProducts = require('./models/PremiumProducts');
const Category = require('./models/Category');
const Product = require('./models/Product');

const { applySecurity, mongoSanitize } = require('./middleware/security');

const app = express();

// Security headers, CORS allowlist and rate limiting - before anything else.
applySecurity(app);

// Only serve safe media types from /uploads, sandboxed (blocks stored XSS).
const { uploadGuard } = require('./middleware/uploadGuard');
app.use('/uploads', uploadGuard);

// Products without an image default to "placeholder-image.jpg" (schema
// default), which several components resolve under /uploads/products/.
// Serve the frontend's placeholder there instead of a 404.
const PLACEHOLDER_CANDIDATES = [
  path.join(__dirname, '../frontend/dist/placeholder-image.jpg'),
  path.join(__dirname, '../frontend/public/placeholder-image.jpg'),
];
app.get(['/uploads/placeholder-image.jpg', '/uploads/products/placeholder-image.jpg'], (req, res, next) => {
  const file = PLACEHOLDER_CANDIDATES.find((p) => fs.existsSync(p));
  if (!file) return next();
  res.set('Cache-Control', 'public, max-age=86400');
  res.sendFile(file);
});

// Upload directory configuration
const UPLOAD_DIRS = {
    products: 'products',
    properties: 'properties',
    usedProducts: 'used-products',
    vendorLogos: 'vendor-logos',
    profiles: 'profiles',
    homepageCategories: 'homepage-categories',
    homepageCards: 'homepage-cards',
    heroCards: 'hero-cards',
    wholesaleSuppliers: 'wholesale-suppliers',
    qrCodes: 'qr-codes',
    paymentReceipts: 'payment-receipts',
    bannerSlides: 'banner-slides',
    siteBranding: 'site-branding'
};

// Base upload path configuration
const UPLOADS_BASE_DIR = 'uploads';
const UPLOADS_ABSOLUTE_PATH = path.join(__dirname, UPLOADS_BASE_DIR);
const ROOT_UPLOADS_PATH = path.join(__dirname, '..', UPLOADS_BASE_DIR);

// Ensure upload directories exist
const ensureUploadDirectories = () => {
    // Create base uploads directory
    if (!fs.existsSync(UPLOADS_ABSOLUTE_PATH)) {
        fs.mkdirSync(UPLOADS_ABSOLUTE_PATH, { recursive: true });
    }

    // Create all upload type directories
    Object.values(UPLOAD_DIRS).forEach(dir => {
        const fullPath = path.join(UPLOADS_ABSOLUTE_PATH, dir);
        if (!fs.existsSync(fullPath)) {
            fs.mkdirSync(fullPath, { recursive: true });
        }
    });
};

// Initialize upload directories
ensureUploadDirectories();

// Apply compression FIRST (before any routes)
app.use(compressionMiddleware);

// Apply cache headers SECOND (before serving static files)
app.use(cacheHeaders);

// Express 4's type list has no AVIF, so it was sent as a generic download
express.static.mime.define({ 'image/avif': ['avif'] });

// Serve homepage category images with optimized settings (both root and backend)
app.use('/uploads/homepage-categories', express.static(path.join(ROOT_UPLOADS_PATH, 'homepage-categories'), {
    fallthrough: true,
    maxAge: '365d',
    immutable: true,
    etag: true,
    lastModified: true,
    setHeaders: (res) => {
      res.set('X-Content-Type-Options', 'nosniff');
    }
}));
app.use('/uploads/homepage-categories', express.static(path.join(UPLOADS_ABSOLUTE_PATH, 'homepage-categories'), {
    fallthrough: true,
    maxAge: '365d',
    immutable: true,
    etag: true,
    lastModified: true,
    setHeaders: (res) => {
      res.set('X-Content-Type-Options', 'nosniff');
    }
}));

// Serve homepage card images with optimized settings
app.use('/uploads/homepage-cards', express.static(path.join(UPLOADS_ABSOLUTE_PATH, 'homepage-cards'), {
    fallthrough: true,
    maxAge: '365d',
    immutable: true,
    etag: true,
    lastModified: true,
    setHeaders: (res) => {
      res.set('X-Content-Type-Options', 'nosniff');
    }
}));

// Serve QR code images for payment accounts
app.use('/uploads/qr-codes', express.static(path.join(UPLOADS_ABSOLUTE_PATH, 'qr-codes'), {
    fallthrough: true,
    maxAge: '30d',
    etag: true,
    lastModified: true
}));

// Payment receipts are private: see GET /api/orders/:id/receipt (uploadGuard blocks the folder)

// Fix any misplaced product images
const fixProductImages = require('./utils/fixProductImages');
fixProductImages();

// CORS headers for all upload routes - BEFORE static middleware
app.use(['/uploads', '/uploads/products', '/uploads/used-products', '/uploads/vendor-logos', '/uploads/homepage-categories', '/uploads/homepage-cards', '/uploads/properties', '/uploads/qr-codes', '/uploads/payment-receipts', '/uploads/banner-slides', '/uploads/site-branding'], (req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  next();
});

// ⚡ OPTIMIZED: Maximum performance static file serving with aggressive caching
const staticOptions = {
    maxAge: '365d', // 1 year caching for immutable assets
    immutable: true,
    index: false, // Disable directory indexing for security
    etag: true, // Enable ETag for conditional requests
    lastModified: true, // Enable Last-Modified header
    cacheControl: true, // Enable cache control
    setHeaders: (res, filePath) => {
        // Aggressive caching with stale-while-revalidate
        res.set('Cache-Control', 'public, max-age=31536000, stale-while-revalidate=86400, immutable');
        // Security headers
        res.set('X-Content-Type-Options', 'nosniff');
        // Timing headers for performance monitoring
        res.set('Timing-Allow-Origin', '*');
        // Vary header for proper CDN caching
        res.set('Vary', 'Accept-Encoding');
    }
};

// Serve all upload directories with consistent configuration (root and backend)
app.use(`/${UPLOADS_BASE_DIR}`, express.static(ROOT_UPLOADS_PATH, staticOptions));
app.use(`/${UPLOADS_BASE_DIR}`, express.static(UPLOADS_ABSOLUTE_PATH, staticOptions));

Object.entries(UPLOAD_DIRS).forEach(([key, dir]) => {
    const urlPath = `/${UPLOADS_BASE_DIR}/${dir}`;
    const rootDirPath = path.join(ROOT_UPLOADS_PATH, dir);
    const dirPath = path.join(UPLOADS_ABSOLUTE_PATH, dir);
    
    app.use(urlPath, express.static(rootDirPath, staticOptions));
    app.use(urlPath, express.static(dirPath, staticOptions));
    
    if (process.env.NODE_ENV !== 'production') {
        console.log(`📁 Serving ${key} at ${urlPath} from ${dirPath}`);
    }
});

// CRITICAL: Import all models at the top for serverless
const User = require('./models/User');
const Property = require('./models/Property');
const UsedProduct = require('./models/UsedProduct');

// Import route modules
const cartRoutes = require('./routes/cartRoutes');
const orderRoutes = require('./routes/orderRoutes');
const vendorAuthRoutes = require('./routes/vendorAuth');
// CRITICAL: Import ALL missing vendor routes
const vendorProductRoutes = require('./routes/vendorProducts');
const vendorOrderRoutes = require('./routes/vendorOrders');
const vendorCategoryRoutes = require('./routes/vendorCategories');
const vendorAnalyticsRoutes = require('./routes/vendorAnalytics');
const vendorCommissionRoutes = require('./routes/vendorCommissions');
const propertyRoutes = require('./routes/properties');
const usedProductRoutes = require('./routes/usedProducts');
const emailRoutes = require('./routes/emailRoutes');
const emailVerificationRoutes = require('./routes/emailVerificationRoutes');
const newsletterRoutes = require('./routes/newsletterRoutes');
const adminNewsletterRoutes = require('./routes/adminNewsletterRoutes');
const adminManagementRoutes = require('./routes/adminManagementRoutes');
const adminAuthRoutes = require('./routes/adminAuth');
const adminCommissionRoutes = require('./routes/adminCommissionRoutes');
// CRITICAL: Import ALL missing admin routes
const adminCategoryRoutes = require('./routes/adminCategoryRoutes');
const adminOrderRoutes = require('./routes/adminOrders');
const adminProductRoutes = require('./routes/adminProductRoutes');
const adminUserRoutes = require('./routes/adminUserRoutes');
const adminStatsRoutes = require('./routes/adminStatsRoutes');
const adminPropertiesRoutes = require('./routes/adminProperties');
const adminUsedProductsRoutes = require('./routes/adminUsedProducts');
const adminVendorRoutes = require('./routes/adminVendor');
const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const seoRoutes = require('./routes/seoRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const statusRoutes = require('./routes/simpleStatusRoutes');
const inventoryRoutes = require('./routes/inventory');
const contactPublicRouter = require('./routes/contact');
const contactAdminRouter = require('./routes/contact').adminRouter;
const wholesaleRoutes = require('./routes/wholesale');
const paymentAccountRoutes = require('./routes/paymentAccountRoutes');
const siteSettingsRoutes = require('./routes/siteSettingsRoutes');

// Body parsing. File uploads go through multer (multipart), so JSON bodies
// never need to be large; a small cap limits memory-exhaustion attacks.
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(mongoSanitize);

// CRITICAL FIX: Enhanced connection state management for serverless
let isConnected = false;
let connectingPromise = null;

const connectToDatabase = async () => {
  console.log('🔍 connectToDatabase() called');
  console.log('📊 Current connection state:', mongoose.connection.readyState);
  console.log('🌐 MONGODB_URI available:', !!process.env.MONGODB_URI);
  
  if (isConnected && mongoose.connection.readyState === 1) {
    console.log('✅ Already connected, reusing connection');
    return;
  }
  
  // If already connecting, wait for that connection
  if (connectingPromise) {
    console.log('⏳ Connection in progress, waiting...');
    await connectingPromise;
    return;
  }
  
  try {
    const isDev = process.env.NODE_ENV !== 'production';
    const mongoUri = process.env.MONGODB_URI || (isDev ? 'mongodb://localhost:27017/internationaltijarat' : null);
    
    if (!mongoUri) {
      throw new Error('MONGODB_URI environment variable is not set in production');
    }

    console.log('🔗 Connecting to MongoDB...');
    console.log('🎯 URI host:', mongoUri.includes('@') ? mongoUri.split('@')[1]?.split('/')[0] : 'localhost');
    console.log('🌍 Environment:', process.env.NODE_ENV);
    
    // Simplified connection options for better reliability
    connectingPromise = mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      maxPoolSize: 10,
      minPoolSize: 1,
      retryWrites: true,
      w: 'majority'
    });
    
    await connectingPromise;
    connectingPromise = null;
    isConnected = true;
    console.log('✅ MongoDB connected successfully');
    console.log('📊 Final connection state:', mongoose.connection.readyState);
    console.log('🗄️ Database name:', mongoose.connection.name);
    console.log('🌐 Host:', mongoose.connection.host);
  } catch (error) {
    connectingPromise = null;
    isConnected = false;
    console.error('❌ MongoDB connection failed:', error.message);
    console.error('🔍 Error details:', {
      name: error.name,
      code: error.code,
      codeName: error.codeName
    });
    throw error;
  }
};

// ENHANCED: Middleware to ensure database connection before any database operation
// Fast path: when connected (the normal case) this is a single property check.
const ensureConnection = async (req, res, next) => {
  if (mongoose.connection.readyState === 1) return next();

  try {
    await connectToDatabase();
    return next();
  } catch (error) {
    console.error('❌ [ensureConnection] Database unavailable:', error.message);
    if (!res.headersSent) {
      return res.status(503).json({
        success: false,
        message: 'Service temporarily unavailable. Please try again shortly.'
      });
    }
  }
};

// Special Products Routes
// Get all featured products
app.get('/api/special/featured', async (req, res) => {
    try {
        const featuredProducts = await FeaturedProducts.findOne()
            .populate({
                path: 'products',
                populate: [
                    { path: 'category' },
                    { path: 'vendor', select: 'name shopName' }
                ]
            });
        
        if (!featuredProducts) {
            return res.json([]);
        }

        const layoutMap = new Map();
        if (Array.isArray(featuredProducts.layoutConfig)) {
            featuredProducts.layoutConfig.forEach(cfg => {
                if (cfg && cfg.productId) {
                    layoutMap.set(cfg.productId.toString(), cfg);
                }
            });
        }

        // Filter out any null or undefined products
        const validProducts = featuredProducts.products
            .filter(product => product && product._id)
            .map(product => {
                const prodObj = product.toObject ? product.toObject() : { ...product };
                const cfg = layoutMap.get(prodObj._id.toString());
                prodObj.slotSize = cfg?.slotSize || 'small';
                prodObj.order = cfg?.order !== undefined ? cfg.order : 0;
                return prodObj;
            });

        // If layoutConfig was defined, sort by order; otherwise keep current array order
        if (layoutMap.size > 0) {
            validProducts.sort((a, b) => a.order - b.order);
        }

        res.json(validProducts);
    } catch (error) {
        console.error('Featured products error:', error);
        res.status(500).json({ message: error.message });
    }
});

// Get all premium products
app.get('/api/special/premium', async (req, res) => {
    try {
        const premiumProducts = await PremiumProducts.findOne()
            .populate({
                path: 'products',
                populate: [
                    { path: 'category' },
                    { path: 'vendor' }
                ]
            });

        const products = premiumProducts ? premiumProducts.products : [];
        res.json(products);
    } catch (error) {
        console.error('Error fetching premium products:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
});

// Banner Management Routes mounted via bannerRoutes (see /api/banner below)

// Update featured products (admin only)
app.put('/api/special/featured', authenticateAdmin, async (req, res) => {
    try {
        const { productIds, layoutConfig } = req.body;

        if (!Array.isArray(productIds)) {
            return res.status(400).json({ message: 'productIds must be an array of product IDs' });
        }

        // Limit maximum featured products (e.g. 30)
        const MAX_FEATURED_PRODUCTS = 30;
        if (productIds.length > MAX_FEATURED_PRODUCTS) {
            return res.status(400).json({ 
                message: `Cannot feature more than ${MAX_FEATURED_PRODUCTS} products` 
            });
        }

        // Validate all product IDs are valid ObjectIds
        const validIds = [];
        for (const id of productIds) {
            if (!mongoose.Types.ObjectId.isValid(id)) {
                return res.status(400).json({ message: `Invalid product ID: ${id}` });
            }
            if (!validIds.includes(id.toString())) {
                validIds.push(id.toString());
            }
        }

        // Process and validate layoutConfig if provided
        const ALLOWED_SLOT_SIZES = ['hero', 'wide', 'tall', 'small'];
        let cleanLayoutConfig = [];

        if (Array.isArray(layoutConfig) && layoutConfig.length > 0) {
            cleanLayoutConfig = layoutConfig
                .filter(cfg => cfg && cfg.productId && validIds.includes(cfg.productId.toString()))
                .map((cfg, idx) => ({
                    productId: cfg.productId,
                    slotSize: ALLOWED_SLOT_SIZES.includes(cfg.slotSize) ? cfg.slotSize : 'small',
                    order: Number.isInteger(cfg.order) && cfg.order >= 0 ? cfg.order : idx
                }));
        } else {
            // Sensible default: first product = hero, rest = small
            cleanLayoutConfig = validIds.map((id, idx) => ({
                productId: id,
                slotSize: idx === 0 ? 'hero' : 'small',
                order: idx
            }));
        }

        let featuredProducts = await FeaturedProducts.findOne();
        if (!featuredProducts) {
            featuredProducts = new FeaturedProducts();
        }
        
        featuredProducts.products = validIds;
        featuredProducts.layoutConfig = cleanLayoutConfig;
        featuredProducts.lastUpdated = Date.now();
        await featuredProducts.save();
        
        const updatedDoc = await FeaturedProducts.findOne()
            .populate({
                path: 'products',
                populate: [
                    { path: 'category' },
                    { path: 'vendor', select: 'name shopName' }
                ]
            });

        // Clear server-side cache and purge Cloudflare so homepage shows new products immediately
        await cacheService.del('cache:/api/homepage/all-data');
        if (cacheService.clearPattern) {
            await cacheService.clearPattern('homepage');
        }
        const siteUrl = process.env.SITE_URL || 'https://internationaltijarat.com';
        purgeCloudflareUrls([`${siteUrl}/api/homepage/all-data`, `${siteUrl}/`]);
        
        const layoutMap = new Map();
        if (Array.isArray(updatedDoc.layoutConfig)) {
            updatedDoc.layoutConfig.forEach(cfg => {
                if (cfg && cfg.productId) {
                    layoutMap.set(cfg.productId.toString(), cfg);
                }
            });
        }

        const validProducts = (updatedDoc.products || [])
            .filter(p => p && p._id)
            .map(p => {
                const prodObj = p.toObject ? p.toObject() : { ...p };
                const cfg = layoutMap.get(prodObj._id.toString());
                prodObj.slotSize = cfg?.slotSize || 'small';
                prodObj.order = cfg?.order !== undefined ? cfg.order : 0;
                return prodObj;
            });

        if (layoutMap.size > 0) {
            validProducts.sort((a, b) => a.order - b.order);
        }

        res.json(validProducts);
    } catch (error) {
        console.error('Update featured products error:', error);
        res.status(500).json({ message: error.message });
    }
});

// Update premium products (admin only)
app.put('/api/special/premium', authenticateAdmin, async (req, res) => {
    try {
        const { productIds } = req.body;
        let premiumProducts = await PremiumProducts.findOne();
        
        if (!premiumProducts) {
            premiumProducts = new PremiumProducts();
        }
        
        premiumProducts.products = productIds;
        premiumProducts.lastUpdated = Date.now();
        await premiumProducts.save();
        
        const updatedProducts = await PremiumProducts.findOne()
            .populate('products');

        // Clear server-side cache and purge Cloudflare so homepage shows new products immediately
        await cacheService.del('cache:/api/homepage/all-data');
        const siteUrl = process.env.SITE_URL || 'https://internationaltijarat.com';
        purgeCloudflareUrls([`${siteUrl}/api/homepage/all-data`, `${siteUrl}/`]);
        
        res.json(updatedProducts.products);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Get products by category for selection
app.get('/api/special/category/:categoryId', async (req, res) => {
    try {
        const { categoryId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(categoryId)) {
            return res.status(400).json({ message: 'Invalid category ID' });
        }
        const products = await Product.find({ category: categoryId })
            .sort({ createdAt: -1 })
            .limit(200)
            .lean();
        res.json(products);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Enhanced health check endpoint with database diagnostics
app.get('/api/health', async (req, res) => {
  const healthCheck = {
    status: 'OK',
    timestamp: new Date().toISOString(),
    version: 'ENHANCED_CONNECTION_v4.0_20250819',
    environment: process.env.NODE_ENV || 'development',
    // Database diagnostics
    database: {
      readyState: mongoose.connection.readyState,
      readyStateName: ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState],
      host: mongoose.connection.host || 'unknown',
      name: mongoose.connection.name || 'unknown',
      hasMongoUri: !!process.env.MONGODB_URI,
      mongoUriHost: process.env.MONGODB_URI ? process.env.MONGODB_URI.split('@')[1]?.split('/')[0] : 'none'
    }
  };
  
  // Test database connection if connected
  if (mongoose.connection.readyState === 1) {
    try {
      const testCollection = mongoose.connection.db.collection('products');
      const count = await testCollection.countDocuments({});
      healthCheck.database.testQuery = `✅ Found ${count} products`;
      healthCheck.database.testStatus = 'success';
    } catch (testError) {
      healthCheck.database.testQuery = `❌ Test failed: ${testError.message}`;
      healthCheck.database.testStatus = 'failed';
    }
  }
  
  res.json(healthCheck);
});

app.get('/api/test', (req, res) => {
  res.json({ 
    message: 'Simplified API is working', 
    version: 'SERVERLESS_v3.0',
    timestamp: new Date().toISOString(),
    pathToRegexpStatus: 'COMPLETELY_REMOVED'
  });
});

// CRITICAL: Apply ensureConnection middleware to all database routes
// Discount campaigns: keep prices current (see services/promotions.js)
const { promotionsHeartbeat, promotionsBeforeOrder, startPromotionScheduler } = require('./services/promotions');
// Back-in-stock and price-drop alerts (see services/productAlerts.js)
const { alertsHeartbeat, startAlertScheduler } = require('./services/productAlerts');
const { startSalesCounter } = require('./services/salesCounter');
const ORDER_CREATE_PATHS = new Set(['/', '/create', '/with-receipt']);
app.use('/api/cart', ensureConnection, promotionsHeartbeat, cartRoutes);
app.use('/api/orders', ensureConnection, (req, res, next) => (req.method === 'POST' && ORDER_CREATE_PATHS.has(req.path) ? promotionsBeforeOrder(req, res, next) : next()), orderRoutes);

// CRITICAL: Mount specific vendor routes BEFORE general vendor routes
app.use('/api/vendors/products', ensureConnection, vendorProductRoutes);
// Vendor commission routes - Keep original structure that was working
app.use('/api/vendors/commissions', ensureConnection, vendorCommissionRoutes);
app.use('/api/vendors/orders', ensureConnection, vendorOrderRoutes);
app.use('/api/vendors/categories', ensureConnection, vendorCategoryRoutes);
app.use('/api/vendors/analytics', ensureConnection, vendorAnalyticsRoutes);
app.use('/api/vendors', ensureConnection, vendorAuthRoutes); // Mount general routes LAST

app.use('/api/properties', ensureConnection, propertyRoutes);
app.use('/api/used-products', ensureConnection, usedProductRoutes);
app.use('/api/email', ensureConnection, emailRoutes);
app.use('/api/email-verification', ensureConnection, emailVerificationRoutes);
app.use('/api/newsletter', ensureConnection, newsletterRoutes);
app.use('/api/admin/management', ensureConnection, adminManagementRoutes);
app.use('/api/admin/settings', ensureConnection, siteSettingsRoutes);
app.use('/api/admin/returns', ensureConnection, authenticateAdmin, require('./routes/adminReturnRoutes'));
app.use('/api/admin/promotions', ensureConnection, authenticateAdmin, require('./routes/adminPromotionRoutes'));
app.use('/api/settings', ensureConnection, siteSettingsRoutes);
app.use('/api/admin', ensureConnection, adminAuthRoutes);
// CRITICAL: Add ALL missing admin routes that were causing 404 errors
app.use('/api/admin/categories', ensureConnection, adminCategoryRoutes);
app.use('/api/admin/orders', ensureConnection, adminOrderRoutes);
app.use('/api/admin/products', ensureConnection, adminProductRoutes);
app.use('/api/admin/users', ensureConnection, adminUserRoutes);
app.use('/api/admin/dashboard', ensureConnection, adminStatsRoutes);
app.use('/api/admin/properties', ensureConnection, adminPropertiesRoutes);
app.use('/api/admin/used-products', ensureConnection, adminUsedProductsRoutes);
app.use('/api/admin/vendor-management', ensureConnection, adminVendorRoutes);
// Admin commission routes - Organized to avoid conflicts
// Unified commission routes
app.use('/api/admin/commissions', ensureConnection, adminCommissionRoutes);  // This will handle all commission routes
app.use('/api/admin/newsletter', ensureConnection, adminNewsletterRoutes); // Admin newsletter routes
app.use('/api/admin/contacts', ensureConnection, contactAdminRouter); // Admin contact routes
app.use('/api/contact', ensureConnection, contactPublicRouter); // Public contact routes
app.use('/api/payment-accounts', ensureConnection, paymentAccountRoutes); // Payment account routes
app.use('/api/auth', ensureConnection, authRoutes);
app.use('/api/product-alerts', ensureConnection, require('./routes/productAlertRoutes'));
app.use('/api/client-errors', require('./routes/clientErrorRoutes'));
app.use('/api/products', ensureConnection, promotionsHeartbeat, alertsHeartbeat, productRoutes);
app.use('/api/reviews', ensureConnection, require('./routes/reviewRoutes'));
app.use('/api/recommendations', ensureConnection, require('./routes/recommendationRoutes'));
app.use('/api/search', ensureConnection, promotionsHeartbeat, require('./routes/searchRoutes'));
app.use('/api/special/best-sellers', ensureConnection, require('./routes/bestSellerRoutes'));
app.use('/api/categories', ensureConnection, categoryRoutes);
app.use('/api/seo', ensureConnection, seoRoutes);
// ⚡ OPTIMIZED ROUTE ORDER: Homepage routes - most specific first
// Place the optimized all-data endpoint FIRST to prevent route conflicts
app.use('/api/homepage', ensureConnection, promotionsHeartbeat, require('./routes/homepageOptimized'));
app.use('/api/homepage/categories', ensureConnection, require('./routes/homepageCategoryRoutes'));
app.use('/api/homepage/static-categories', ensureConnection, require('./routes/homepageStaticCategoryRoutes'));
app.use('/api/homepage/cards', ensureConnection, homepageCardRoutes);
app.use('/api/homepage/hero-cards', ensureConnection, require('./routes/heroCardRoutes'));

// Storefront version (services/storefrontVersion.js): the storefront adds it to
// /api/homepage/all-data?v=..., so admin changes show at once despite edge and
// browser caches. Tiny, never cached, and deliberately outside /api/homepage/
// (Cloudflare caches that whole path).
const { getStorefrontVersion } = require('./services/storefrontVersion');
app.get('/api/storefront/version', ensureConnection, async (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'CDN-Cache-Control': 'no-store' });
  res.json({ v: await getStorefrontVersion() });
});
app.use('/api/banner', ensureConnection, bannerRoutes);
app.use('/api/homepage/banners', ensureConnection, bannerRoutes);

// Other API routes
app.use('/api/prerender', ensureConnection, require('./routes/prerenderRoutes')); // SEO prerender routes
app.use('/api/footer-categories', ensureConnection, require('./routes/publicFooterRoutes'));
app.use('/api/payments', ensureConnection, paymentRoutes);
app.use('/api/status', ensureConnection, statusRoutes);
app.use('/api/inventory', ensureConnection, inventoryRoutes);
app.use('/api/wholesale', ensureConnection, wholesaleRoutes);

// Placeholder route to match frontend requests
app.get('/api/placeholder/:w/:h', (req, res) => {
  const { w, h } = req.params;
  const svg = `
    <svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#f0f0f0"/>
      <text x="50%" y="50%" font-family="Arial, sans-serif" font-size="14" fill="#999" text-anchor="middle" dy=".3em">
        ${w} x ${h}
      </text>
    </svg>
  `;
  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(svg);
});

// Import bot detection
const { isBotRequest } = require('./middleware/botDetection');
const prerenderRoutes = require('./routes/prerenderRoutes');

// Dynamic rendering: Serve prerendered HTML to bots, SPA to users
app.get('/', async (req, res, next) => {
  try {
    const userAgent = req.get('user-agent') || '';
    
    if (isBotRequest(userAgent)) {
      console.log(`🤖 Bot detected, serving prerendered HTML: ${userAgent.substring(0, 50)}...`);
      const html = await prerenderRoutes.generateHomepageHTML();
      res.set('Content-Type', 'text/html');
      res.set('Cache-Control', 'public, max-age=3600');
      return res.send(html);
    }
    
    // Serve SPA for regular users
    const frontendPath = path.join(__dirname, '../frontend/dist/index.html');
    if (fs.existsSync(frontendPath)) {
      return res.sendFile(frontendPath);
    }
    
    // Fallback: serve a basic HTML that loads the SPA
    res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>International Tijarat</title>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <script>window.location.href = 'https://internationaltijarat.com';</script>
      </head>
      <body>
        <p>Loading... <a href="https://internationaltijarat.com">Click here if not redirected</a></p>
      </body>
      </html>
    `);
  } catch (error) {
    console.error('Error in dynamic rendering:', error);
    next(error);
  }
});

// Serve static frontend files for SPA
const frontendDistPath = path.join(__dirname, '../frontend/dist');
if (fs.existsSync(frontendDistPath)) {
  app.use(express.static(frontendDistPath, {
    maxAge: '1y',
    immutable: true,
    index: false, // Don't auto-serve index.html
    setHeaders: (res, filePath) => {
      // Ensure correct MIME types for all files
      if (filePath.endsWith('.js')) {
        res.setHeader('Content-Type', 'application/javascript; charset=UTF-8');
      } else if (filePath.endsWith('.mjs')) {
        res.setHeader('Content-Type', 'application/javascript; charset=UTF-8');
      } else if (filePath.endsWith('.jsx')) {
        // CRITICAL: JSX files should never be served - this is a build issue
        console.error('⚠️ WARNING: Attempting to serve JSX source file:', filePath);
        res.setHeader('Content-Type', 'application/javascript; charset=UTF-8');
      } else if (filePath.endsWith('.css')) {
        res.setHeader('Content-Type', 'text/css; charset=UTF-8');
      } else if (filePath.endsWith('.json')) {
        res.setHeader('Content-Type', 'application/json; charset=UTF-8');
      } else if (filePath.endsWith('.html')) {
        res.setHeader('Content-Type', 'text/html; charset=UTF-8');
      }
      // Security headers
      res.setHeader('X-Content-Type-Options', 'nosniff');
    }
  }));
  console.log('✅ Serving frontend static files from:', frontendDistPath);
} else {
  console.error('⚠️ Frontend dist directory not found at:', frontendDistPath);
  console.error('⚠️ Please run "npm run build" in the frontend directory');
}

// Central error handler. Honors HTTP status codes set by body-parser
// (400 bad JSON, 413 too large), multer, and http-errors; never leaks stack
// traces or internal messages for 5xx errors.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  let status = error.status || error.statusCode || 500;
  if (error.name === 'MulterError') status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
  if (error.name === 'CastError') status = 400;

  if (status >= 500) {
    reportError(error, { method: req.method, path: req.path, status });
  }

  res.status(status).json({
    success: false,
    message: status >= 500 ? 'Internal server error' : (error.expose === false ? 'Bad request' : error.message),
    path: req.path
  });
});

// 404 handler for API routes only
app.use('/api/*', (req, res) => {
  console.log(`❓ API route not found: ${req.method} ${req.originalUrl}`);
  res.status(404).json({ 
    message: 'API route not found', 
    path: req.originalUrl,
    timestamp: new Date().toISOString()
  });
});

// Catch-all for frontend routes (SPA) with bot detection
app.get('*', async (req, res) => {
  try {
    const userAgent = req.get('user-agent') || '';
    
    // If bot detected, serve prerendered HTML
    if (isBotRequest(userAgent)) {
      console.log(`🤖 Bot detected on ${req.path}, serving prerendered HTML: ${userAgent.substring(0, 50)}...`);
      
      // For products page, generate products HTML
      if (req.path === '/products' || req.path.startsWith('/products/')) {
        const html = await prerenderRoutes.generateProductsPageHTML(req.path);
        res.set('Content-Type', 'text/html');
        res.set('Cache-Control', 'public, max-age=3600');
        return res.send(html);
      }
      
      // For homepage, use homepage HTML
      if (req.path === '/' || req.path === '') {
        const html = await prerenderRoutes.generateHomepageHTML();
        res.set('Content-Type', 'text/html');
        res.set('Cache-Control', 'public, max-age=3600');
        return res.send(html);
      }
      
      // For other routes, serve a basic SEO-friendly page
      const html = prerenderRoutes.generateBasicHTML(req.path);
      res.set('Content-Type', 'text/html');
      res.set('Cache-Control', 'public, max-age=3600');
      return res.send(html);
    }
    
    // Serve SPA for regular users
    const frontendPath = path.join(__dirname, '../frontend/dist/index.html');
    if (fs.existsSync(frontendPath)) {
      res.sendFile(frontendPath);
    } else {
      res.status(404).send('Application not found. Please build the frontend first.');
    }
  } catch (error) {
    console.error('Error in catch-all route:', error);
    // Fallback to serving SPA
    const frontendPath = path.join(__dirname, '../frontend/dist/index.html');
    if (fs.existsSync(frontendPath)) {
      res.sendFile(frontendPath);
    } else {
      res.status(500).send('Server error');
    }
  }
});

// CRITICAL: Initialize database connection on module load for serverless
const initializeDatabase = async () => {
  try {
    console.log('🚀 Initializing database connection for serverless...');
    await connectToDatabase();
    console.log('✅ Database initialization completed');
  } catch (error) {
    console.error('❌ Database initialization failed:', error.message);
    // Don't throw - let individual requests handle connection
  }
};

// Initialize database connection
initializeDatabase();

const PORT = process.env.PORT || 3001;

// Always start the server in development, only conditionally in production
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    process.stdout.write(`🚀 Server running on port ${PORT} (${process.env.NODE_ENV || 'development'})\n`);
  });
  startPromotionScheduler();
  startAlertScheduler();
  startSalesCounter(); // keeps Product.salesCount in step with delivered orders
}

module.exports = app;
