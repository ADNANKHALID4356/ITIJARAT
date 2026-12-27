const Product = require('../models/Product');
const Inventory = require('../models/Inventory');
const StockManager = require('../services/StockManager');
const cacheService = require('../services/cacheService');
const logger = require('../utils/logger');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const { getUploadUrl } = require('../utils/urlHelpers');

// Typed text becomes a literal pattern, never regex syntax ("(" or ".*" used to crash or match everything)
const { stripComputedFields } = require('../utils/productWriteGuard');
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Helper function to get optimized image variants
const getOptimizedImagePaths = (originalPath) => {
  if (!originalPath) return null;
  
  const ext = path.extname(originalPath);
  const basePathWithoutExt = originalPath.replace(ext, '');
  
  // Convert /uploads/products/image.jpg to absolute path
  const uploadsDir = path.join(__dirname, '..', 'uploads');
  const relativeBase = basePathWithoutExt.startsWith('/uploads/') 
    ? basePathWithoutExt.replace('/uploads/', '')
    : basePathWithoutExt;
  const absoluteBase = path.join(uploadsDir, relativeBase);
  
  // Check which variants actually exist
  const checkFileExists = (filePath) => {
    try {
      return fs.existsSync(filePath);
    } catch {
      return false;
    }
  };
  
  const result = {
    original: originalPath,
    webp: {},
    avif: {}
  };
  
  // Check WebP variants
  const webpSizes = ['300w', '600w', '1200w', 'full'];
  webpSizes.forEach(size => {
    const suffix = size === 'full' ? '.webp' : `-${size}.webp`;
    const absolutePath = `${absoluteBase}${suffix}`;
    const relativePath = `${basePathWithoutExt}${suffix}`;
    
    if (checkFileExists(absolutePath)) {
      result.webp[size] = relativePath;
    }
  });
  
  // Check AVIF variants
  const avifSizes = ['300w', '600w', '1200w', 'full'];
  avifSizes.forEach(size => {
    const suffix = size === 'full' ? '.avif' : `-${size}.avif`;
    const absolutePath = `${absoluteBase}${suffix}`;
    const relativePath = `${basePathWithoutExt}${suffix}`;
    
    const exists = checkFileExists(absolutePath);
    // Log for debugging (first 2 products only to avoid spam)
    if (originalPath.includes('1764071486387') || originalPath.includes('1763861219600')) {
      console.log(`[AVIF CHECK] ${size}:`, exists ? '✅ EXISTS' : '❌ MISSING', absolutePath);
    }
    
    if (exists) {
      result.avif[size] = relativePath;
    }
  });
  
  return result;
};

// Helper function to transform product images with better error handling
const transformProductImages = (product) => {
  if (!product) {
    console.error('❌ [TRANSFORM] Null/undefined product passed to transformProductImages');
    return null;
  }

  try {
    console.log('� [TRANSFORM] Input:', {
      id: product._id,
      title: product.title,
      rawImage: product.image,
      rawImages: product.images
    });

    // Helper to add prefix and normalize extension
    const addUploadPrefix = (imagePath) => {
      if (!imagePath) return null;
      
      // Normalize extension to lowercase
      const ext = path.extname(imagePath);
      const normalizedPath = ext ? imagePath.replace(ext, ext.toLowerCase()) : imagePath;
      
      // If already has /uploads/ prefix, return normalized
      if (normalizedPath.startsWith('/uploads/')) return normalizedPath;
      // If has uploads/ prefix (no leading slash), add slash
      if (normalizedPath.startsWith('uploads/')) return `/${normalizedPath}`;
      // Otherwise add /uploads/products/ prefix
      return `/uploads/products/${normalizedPath}`;
    };

    // Ensure we have arrays even if empty
    const images = Array.isArray(product.images) ? product.images : [];
    
    // Convert sizeStock Map to plain object if needed (for lean queries)
    let sizeStock = product.sizeStock;
    if (sizeStock && typeof sizeStock === 'object' && sizeStock.constructor.name === 'Map') {
      sizeStock = Object.fromEntries(sizeStock);
    }
    
    // Generate optimized paths for main image
    const mainImagePath = addUploadPrefix(product.image);
    const optimizedMainImage = getOptimizedImagePaths(mainImagePath);
    
    // Generate optimized paths for additional images
    const optimizedImages = images.map(img => {
      const imgPath = addUploadPrefix(img);
      return getOptimizedImagePaths(imgPath);
    });
    
    const transformed = {
      ...product,
      image: mainImagePath,
      images: images.map(img => addUploadPrefix(img)),
      // Add optimized image paths for frontend
      optimizedImage: optimizedMainImage,
      optimizedImages: optimizedImages,
      sizeStock: sizeStock
    };
    
    console.log('✅ [TRANSFORM] Image paths updated:', {
      mainImage: transformed.image,
      additionalImages: transformed.images?.length || 0,
      optimizedVariants: optimizedMainImage ? 'included' : 'none'
    });
    
    return transformed;
  } catch (error) {
    console.error('❌ Error in transformProductImages:', error, 'Product:', product);
    return null;
  }
};

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '..', 'uploads', 'products');
    // Create directory if it doesn't exist
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    // Use consistent naming format: product-timestamp-randomid.ext
    const timestamp = Date.now();
    const randomId = Math.random().toString(36).substring(2, 11);
    const ext = path.extname(file.originalname).toLowerCase();
    const filename = `product-${timestamp}-${randomId}${ext}`;
    console.log('📸 Saving product image as:', filename);
    cb(null, filename);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB limit
  },
  fileFilter: function (req, file, cb) {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

// Get all products
// What a product card in a list needs. Internal fields (revenue, views, wholesale
// contacts, stock per size) and sellers' private contact details stay out of public lists.
const LIST_FIELDS = 'title description price originalPrice discount image images category mainCategory subCategory brand rating reviewCount salesCount stock vendor slug createdAt hasSizes shipping wholesaleAvailable';
const LIST_PROJECTION = Object.fromEntries(LIST_FIELDS.split(' ').map((field) => [field, 1]));
const LIST_VENDOR_FIELDS = 'businessName rating';

const getAllProducts = async (req, res) => {
  try {
    const startTime = Date.now();
    
    // Only log in development mode
    if (process.env.NODE_ENV !== 'production') {
      console.log('🔍 [PRODUCTS FETCH] Request received:', {
        query: req.query,
        path: req.path
      });
    }

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;
    
    // Build filter conditions
    const filter = {}; // Show all products (admin and vendor products)
    
    if (req.query.category) {
      // Find category by name to get ObjectId for filtering
      const Category = require('../models/Category');
      
      // First try exact match
      let categoryDoc = await Category.findOne({ name: req.query.category }).lean();
      
      // If exact match not found, try case-insensitive search
      if (!categoryDoc) {
        categoryDoc = await Category.findOne({ 
          name: { $regex: new RegExp(escapeRegex(req.query.category), 'i') } 
        });
      }
      
      // If still not found, try partial match
      if (!categoryDoc) {
        categoryDoc = await Category.findOne({ 
          name: { $regex: new RegExp(escapeRegex(req.query.category).replace(/[-\s]/g, '.*'), 'i') } 
        });
      }
      
      if (categoryDoc) {
        filter.$or = [
          { mainCategory: { $in: [categoryDoc._id] } },
          { subCategory: { $in: [categoryDoc._id] } },
          { category: { $in: [categoryDoc._id] } }
        ];
      } else {
        // If no category found in database, try direct string matching on product fields
        const categoryRegex = new RegExp(escapeRegex(req.query.category).replace(/[-\s&]/g, '.*'), 'i');
        
        // Try multiple variations of the category name
        const categoryVariations = [
          req.query.category,
          req.query.category.replace(/-/g, ' '),
          req.query.category.replace(/-/g, ' & '),
          req.query.category.split('-').map(word => 
            word.charAt(0).toUpperCase() + word.slice(1)
          ).join(' ')
        ];
        
        filter.$or = [
          // Search in populated category names (when categories are populated)
          { 'mainCategory.name': { $in: categoryVariations } },
          { 'subCategory.name': { $in: categoryVariations } },
          { 'category.name': { $in: categoryVariations } },
          // Search with regex for partial matches
          { 'mainCategory.name': categoryRegex },
          { 'subCategory.name': categoryRegex },
          { 'category.name': categoryRegex }
        ];
      }
    }
    
    if (req.query.subCategory) {
      const Category = require('../models/Category');
      const categoryDoc = await Category.findOne({ name: req.query.subCategory }).lean();
      if (categoryDoc) {
        // Add to existing filter or create new one
        if (filter.$or) {
          filter.$and = [
            { $or: filter.$or },
            { $or: [
              { subCategory: { $in: [categoryDoc._id] } },
              { category: { $in: [categoryDoc._id] } }
            ]}
          ];
          delete filter.$or;
        } else {
          filter.$or = [
            { subCategory: { $in: [categoryDoc._id] } },
            { category: { $in: [categoryDoc._id] } }
          ];
        }
      }
    }
    
    if (req.query.search) {
      const searchRegex = new RegExp(escapeRegex(String(req.query.search).slice(0, 80)), 'i');
      filter.$or = [
        { title: searchRegex },
        { description: searchRegex },
        { keywords: { $in: [searchRegex] } }
      ];
    }
    
    if (req.query.minPrice || req.query.maxPrice) {
      filter.price = {};
      if (req.query.minPrice) {
        filter.price.$gte = parseFloat(req.query.minPrice);
      }
      if (req.query.maxPrice) {
        filter.price.$lte = parseFloat(req.query.maxPrice);
      }
    }

    // Sort options
    let sortOption = { createdAt: -1 }; // Default: newest first
    
    if (req.query.sort) {
      switch (req.query.sort) {
        case 'price-low':
          sortOption = { price: 1 };
          break;
        case 'price-high':
          sortOption = { price: -1 };
          break;
        case 'popular':
          sortOption = { salesCount: -1, rating: -1, _id: -1 };
          break;
        case 'rating':
          sortOption = { rating: -1, reviewCount: -1 };
          break;
        case 'newest':
          sortOption = { createdAt: -1 };
          break;
        case 'oldest':
          sortOption = { createdAt: 1 };
          break;
      }
    }

    // ⚡ OPTIMIZED: Reduce logging in production
    if (process.env.NODE_ENV !== 'production') {
      console.log('🔍 Executing product query with filter:', JSON.stringify(filter));
      console.log('🔍 Sort option:', sortOption);
      console.log('🔍 Skip:', skip, 'Limit:', limit);
    }

    const queryStartTime = Date.now();
    
    // Determine if we should use category-interleaved sorting
    // Only apply when using default sort (relevance/newest) and no specific category/search filter
    // This creates a round-robin mix: latest from Cat A, latest from Cat B, latest from Cat C, etc.
    const useInterleavedSort = !req.query.sort && !req.query.category && !req.query.subCategory && !req.query.search;
    
    let products;
    let totalProducts;
    
    if (useInterleavedSort) {
      // ⚡ Category-interleaved sorting via aggregation pipeline
      // Step 1: Sort all matching products by newest first
      // Step 2: Group by mainCategory, assigning each product a rank within its category
      // Step 3: Sort by rank (interleave), then by date within each rank level
      // Step 4: Skip/limit for pagination (works naturally on the interleaved order)
      const pipeline = [
        { $match: filter },
        { $sort: { createdAt: -1 } },
        { $group: {
          _id: { $ifNull: [{ $arrayElemAt: ['$mainCategory', 0] }, null] },
          products: { $push: '$$ROOT' }
        }},
        { $unwind: { path: '$products', includeArrayIndex: 'categoryRank' } },
        { $replaceRoot: { 
          newRoot: { $mergeObjects: ['$products', { _categoryRank: '$categoryRank' }] }
        }},
        { $sort: { _categoryRank: 1, createdAt: -1 } },
        { $project: LIST_PROJECTION }
      ];
      
      // Count total (same filter, no need for aggregation)
      totalProducts = await Product.countDocuments(filter);
      
      // Execute aggregation with pagination
      products = await Product.aggregate([
        ...pipeline,
        { $skip: skip },
        { $limit: limit }
      ]);
      
      // Populate references on aggregation results (aggregation returns plain objects)
      await Product.populate(products, [
        { path: 'vendor', select: LIST_VENDOR_FIELDS },
        { path: 'mainCategory', select: 'name' },
        { path: 'subCategory', select: 'name' },
        { path: 'category', select: 'name' }
      ]);
      
      console.log('🔀 [PRODUCTS FETCH] Using category-interleaved sorting');
    } else {
      // ⚡ Standard query with user-specified sort/filter
      products = await Product.find(filter)
        .select(LIST_FIELDS)
        .populate('vendor', LIST_VENDOR_FIELDS)
        .populate('mainCategory', 'name')
        .populate('subCategory', 'name')
        .populate('category', 'name')
        .sort(sortOption)
        .skip(skip)
        .limit(limit)
        .lean()
        .exec();
      
      totalProducts = await Product.countDocuments(filter);
    }

    const queryTime = Date.now() - queryStartTime;
    console.log(`⚡ [PRODUCTS FETCH] Query executed in ${queryTime}ms`);
    
    // Log raw product data for debugging
    console.log('📦 [PRODUCTS FETCH] Raw product data:', products.map(p => ({
      id: p._id,
      title: p.title,
      imageCount: p.images ? p.images.length : 0,
      firstImage: p.images && p.images.length > 0 ? p.images[0] : null
    })));

    console.log('📊 [PRODUCTS FETCH] Results:', {
      found: products.length,
      total: totalProducts,
      page,
      totalPages: Math.ceil(totalProducts / limit),
      hasMore: skip + products.length < totalProducts
    });

    console.log('🔄 [PRODUCTS FETCH] Starting image transformation');
    const transformStart = Date.now();

    // Transform products using the simpler approach (like admin panel)
    const transformedProducts = products.map(product => {
      try {
        if (!product) {
          console.error('❌ [PRODUCTS FETCH] Null product encountered');
          return null;
        }
        
        // Helper to add prefix only if needed
        const addUploadPrefix = (imagePath) => {
          if (!imagePath) return null;
          if (imagePath.startsWith('/uploads/')) return imagePath;
          if (imagePath.startsWith('uploads/')) return `/${imagePath}`;
          return `/uploads/products/${imagePath}`;
        };
        
        // Generate optimized paths for main image
        const mainImagePath = addUploadPrefix(product.image);
        const optimizedMainImage = getOptimizedImagePaths(mainImagePath);
        
        // Lists show one photo per product; the gallery's variants come with the product page
        const transformedProduct = {
          ...product, // product is already a plain object due to .lean()
          // cards show a short snippet; the full text is on the product page
          description: typeof product.description === 'string' ? product.description.replace(/<[^>]*>/g, '').slice(0, 240) : product.description,
          image: mainImagePath,
          images: (product.images || []).map(img => addUploadPrefix(img)),
          // Add optimized image paths for frontend
          optimizedImage: optimizedMainImage,
          // Handle populated category fields (they're already plain objects from .lean())
          mainCategoryName: product.mainCategory?.[0]?.name || '',
          subCategoryName: product.subCategory?.[0]?.name || '',
          categoryName: product.category?.[0]?.name || '',
          // Vendor information (already a plain object from .lean())
          vendor: product.vendor ? {
            businessName: product.vendor.businessName,
            email: product.vendor.email,
            contactPhone: product.vendor.contactPhone,
            rating: product.vendor.rating
          } : null
        };

        console.log('✨ [TRANSFORM] Product transformed:', {
          id: product._id,
          title: product.title,
          images: transformedProduct.images
        });

        return transformedProduct;
      } catch (error) {
        console.error('❌ [PRODUCTS FETCH] Error transforming product:', {
          error: error.message,
          productId: product?._id,
          title: product?.title
        });
        return null;
      }
    }).filter(Boolean); // Remove any null products from failed transformations

    res.json({
      success: true,
      products: transformedProducts,
      totalProducts,
      currentPage: page,
      totalPages: Math.ceil(totalProducts / limit),
      hasNextPage: page < Math.ceil(totalProducts / limit),
      hasPrevPage: page > 1
    });
  } catch (error) {
    console.error('Error fetching products:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch products',
      error: error.message
    });
  }
};

// Get product by ID
const getProductById = async (req, res) => {
  try {
    const productId = req.params.id;
    let product = null;
    
    // Check if productId is a valid MongoDB ObjectId format (24 character hex string)
    const mongoose = require('mongoose');
    const isValidObjectId = mongoose.Types.ObjectId.isValid(productId) && productId.length === 24;
    
    if (isValidObjectId) {
      // ⚡ OPTIMIZED: Try database lookup with field selection
      product = await Product.findById(productId)
        .select('title description price originalPrice discount image images video category mainCategory subCategory brand tags rating reviewCount salesCount stock vendor slug metaTitle metaDescription seoKeywords altText canonicalUrl views hasSizes availableSizes sizeStock wholesaleAvailable wholesaleContact wholesalePricing shipping specifications features sku promotion.name promotion.endsAt')
        .populate('vendor', 'businessName email contactPhone rating')
        .populate('mainCategory', 'name')
        .populate('subCategory', 'name')
        .populate('category', 'name')
        .lean();
    }
    
    if (!product) {
      return res.status(404).json({
        success: false,
        message: `Product with ID '${productId}' not found. ${!isValidObjectId ? 'Invalid ID format. ' : ''}Please check the product ID and try again.`
      });
    }

    // Increment view count for database products
    if (product._id) {
      // Use updateOne instead of findByIdAndUpdate for better performance
      await Product.updateOne({ _id: productId }, { $inc: { views: 1 } });
    }

    // Transform image URLs for database products
    const transformedProduct = transformProductImages(product);

    res.json({
      success: true,
      product: transformedProduct
    });
  } catch (error) {
    console.error('Error fetching product:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch product',
      error: error.message
    });
  }
};

// Get product by slug or ID (SEO-friendly unified endpoint)
const getProduct = async (req, res) => {
  try {
    const identifier = req.params.identifier;
    let product = null;
    
    console.log('🔍 [PRODUCT FETCH] Looking for product:', identifier);
    
    // Check if identifier is a valid MongoDB ObjectId format (24 character hex string)
    const mongoose = require('mongoose');
    const isValidObjectId = mongoose.Types.ObjectId.isValid(identifier) && identifier.length === 24;
    
    if (isValidObjectId) {
      // ⚡ OPTIMIZED: Try by ID first with field selection
      product = await Product.findById(identifier)
        .select('title description price originalPrice discount image images video category mainCategory subCategory brand tags rating reviewCount salesCount stock vendor slug metaTitle metaDescription seoKeywords altText canonicalUrl views hasSizes availableSizes sizeStock wholesaleAvailable wholesaleContact wholesalePricing shipping specifications features sku promotion.name promotion.endsAt')
        .populate('vendor', 'businessName email contactPhone rating')
        .populate('mainCategory', 'name slug')
        .populate('subCategory', 'name slug')
        .populate('category', 'name slug')
        .lean();
      
      console.log('📋 [PRODUCT FETCH] Found by ID:', !!product);
    } else {
      // ⚡ OPTIMIZED: Try by slug with field selection
      product = await Product.findOne({ slug: identifier })
        .select('title description price originalPrice discount image images video category mainCategory subCategory brand tags rating reviewCount salesCount stock vendor slug metaTitle metaDescription seoKeywords altText canonicalUrl views hasSizes availableSizes sizeStock wholesaleAvailable wholesaleContact wholesalePricing shipping specifications features sku promotion.name promotion.endsAt')
        .populate('vendor', 'businessName email contactPhone rating')
        .populate('mainCategory', 'name slug')
        .populate('subCategory', 'name slug')
        .populate('category', 'name slug')
        .lean();
      
      console.log('🔗 [PRODUCT FETCH] Found by slug:', !!product);
    }
    
    if (!product) {
      return res.status(404).json({
        success: false,
        message: `Product '${identifier}' not found. Please check the product URL and try again.`
      });
    }

    // Increment view count
    if (product._id) {
      // ⚡ OPTIMIZED: Use updateOne for better performance
      await Product.updateOne({ _id: product._id }, { $inc: { views: 1 } });
    }

    // Transform image URLs
    const transformedProduct = transformProductImages(product);

    // Add SEO data to response
    const seoData = {
      title: product.metaTitle || product.title,
      description: product.metaDescription || transformedProduct.description,
      keywords: product.seoKeywords || product.keywords || [],
      canonicalUrl: product.canonicalUrl || `/product/${product.slug || product._id}`,
      slug: product.slug,
      altText: product.altText
    };

    res.json({
      success: true,
      product: { ...transformedProduct, seo: seoData }
    });
  } catch (error) {
    console.error('Error fetching product:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch product',
      error: error.message
    });
  }
};

// Add new product
const addProduct = async (req, res) => {
  try {
    console.log('🚀 [PRODUCT CREATE] Request received');
    
    const {
      title,
      description,
      price,
      keywords,
      mainCategory,
      subCategory,
      stock,
      specifications,
      tags
    } = req.body;

    console.log('📝 [PRODUCT CREATE] Validating input data...');
    console.log('📦 [PRODUCT CREATE] Product details:', {
      title,
      description: description?.substring(0, 100) + '...',
      price,
      mainCategory,
      subCategory,
      stock,
      keywordCount: keywords?.length,
      specificationsCount: Object.keys(specifications || {}).length,
      tagsCount: tags?.length
    });

    // Handle mainCategory - convert string to ObjectId by looking up Category
    let parsedMainCategory;
    if (mainCategory !== undefined) {
      if (typeof mainCategory === 'string') {
        console.log('➕ [PRODUCT CREATE] Looking up mainCategory:', mainCategory);
        const Category = require('../models/Category');
        const category = await Category.findOne({ name: mainCategory.trim() });
        if (category) {
          parsedMainCategory = [category._id];
          console.log('➕ [PRODUCT CREATE] Found mainCategory ObjectId:', category._id);
        } else {
          console.warn('➕ [PRODUCT CREATE] mainCategory not found:', mainCategory);
          parsedMainCategory = [];
        }
      } else if (Array.isArray(mainCategory)) {
        // Handle array of strings
        const Category = require('../models/Category');
        const categoryIds = [];
        for (const categoryName of mainCategory) {
          if (typeof categoryName === 'string') {
            const category = await Category.findOne({ name: categoryName.trim() });
            if (category) {
              categoryIds.push(category._id);
            }
          } else {
            // Already ObjectId
            categoryIds.push(categoryName);
          }
        }
        parsedMainCategory = categoryIds;
      } else {
        parsedMainCategory = mainCategory;
      }
    }

    // Handle subCategory - convert string to ObjectId by looking up Category
    let parsedSubCategory;
    if (subCategory !== undefined) {
      if (typeof subCategory === 'string') {
        console.log('➕ [PRODUCT CREATE] Looking up subCategory:', subCategory);
        const Category = require('../models/Category');
        const category = await Category.findOne({ name: subCategory.trim() });
        if (category) {
          parsedSubCategory = [category._id];
          console.log('➕ [PRODUCT CREATE] Found subCategory ObjectId:', category._id);
        } else {
          console.warn('➕ [PRODUCT CREATE] subCategory not found:', subCategory);
          parsedSubCategory = [];
        }
      } else if (Array.isArray(subCategory)) {
        // Handle array of strings
        const Category = require('../models/Category');
        const categoryIds = [];
        for (const categoryName of subCategory) {
          if (typeof categoryName === 'string') {
            const category = await Category.findOne({ name: categoryName.trim() });
            if (category) {
              categoryIds.push(category._id);
            }
          } else {
            // Already ObjectId
            categoryIds.push(categoryName);
          }
        }
        parsedSubCategory = categoryIds;
      } else {
        parsedSubCategory = subCategory;
      }
    }

    // Handle other fields
    const parsedKeywords = typeof keywords === 'string' ? keywords.split(',').map(k => k.trim()) : keywords;
    const parsedTags = typeof tags === 'string' ? tags.split(',').map(t => t.trim()) : tags;
    
    // Handle size fields
    const { hasSizes, availableSizes, sizeStock } = req.body;
    let parsedAvailableSizes = [];
    let parsedSizeStock = {};
    
    if (hasSizes === true || hasSizes === 'true') {
      if (availableSizes) {
        if (typeof availableSizes === 'string') {
          try {
            const parsed = JSON.parse(availableSizes);
            // Ensure it's an array of strings, not an array containing a stringified array
            parsedAvailableSizes = Array.isArray(parsed) ? parsed : [parsed];
            console.log('➕ [PRODUCT CREATE] Parsed availableSizes:', parsedAvailableSizes);
          } catch (e) {
            // If JSON parse fails, try comma-separated string
            parsedAvailableSizes = availableSizes.split(',').map(s => s.trim());
            console.log('➕ [PRODUCT CREATE] CSV parsed availableSizes:', parsedAvailableSizes);
          }
        } else if (Array.isArray(availableSizes)) {
          parsedAvailableSizes = availableSizes;
          console.log('➕ [PRODUCT CREATE] Array availableSizes:', parsedAvailableSizes);
        }
      }
      
      // Parse sizeStock and convert to Map
      if (sizeStock) {
        if (typeof sizeStock === 'string') {
          try {
            const parsed = JSON.parse(sizeStock);
            // Convert plain object to Map
            parsedSizeStock = new Map(Object.entries(parsed));
            console.log('➕ [PRODUCT CREATE] Parsed sizeStock:', parsedSizeStock);
          } catch (e) {
            console.warn('➕ [PRODUCT CREATE] Failed to parse sizeStock');
          }
        } else if (typeof sizeStock === 'object' && !(sizeStock instanceof Map)) {
          // Convert plain object to Map
          parsedSizeStock = new Map(Object.entries(sizeStock));
          console.log('➕ [PRODUCT CREATE] Object sizeStock converted to Map:', parsedSizeStock);
        } else {
          parsedSizeStock = sizeStock;
        }
      }
    }
    
    let parsedSpecs;
    if (specifications !== undefined) {
      if (typeof specifications === 'string') {
        try {
          parsedSpecs = JSON.parse(specifications);
        } catch (e) {
          console.warn('➕ [PRODUCT CREATE] Failed to parse specifications, keeping as string');
          parsedSpecs = specifications;
        }
      } else {
        parsedSpecs = specifications;
      }
    }

    // Create product object
    const productData = {
      title,
      description,
      price: parseFloat(price),
      keywords: parsedKeywords || [],
      mainCategory: parsedMainCategory || [],
      subCategory: parsedSubCategory || [],
      tags: parsedTags || [],
      stock: parseInt(stock) || 0,
      specifications: parsedSpecs || [],
      isActive: true
    };

    // Add size fields if enabled
    if (hasSizes === true || hasSizes === 'true') {
      productData.hasSizes = true;
      productData.availableSizes = parsedAvailableSizes || [];
      productData.sizeStock = parsedSizeStock || {};
    }

    // Add wholesale fields if enabled
    const wholesaleAvailable = req.body.wholesaleAvailable;
    if (wholesaleAvailable === true || wholesaleAvailable === 'true') {
      productData.wholesaleAvailable = true;
      
      // Parse wholesaleContact
      if (req.body.wholesaleContact) {
        try {
          const contact = typeof req.body.wholesaleContact === 'string' 
            ? JSON.parse(req.body.wholesaleContact) 
            : req.body.wholesaleContact;
          productData.wholesaleContact = contact;
          console.log('➕ [PRODUCT CREATE] Added wholesale contact');
        } catch (e) {
          console.warn('➕ [PRODUCT CREATE] Failed to parse wholesaleContact:', e.message);
        }
      }
      
      // Parse wholesalePricing
      if (req.body.wholesalePricing) {
        try {
          let pricing = typeof req.body.wholesalePricing === 'string'
            ? JSON.parse(req.body.wholesalePricing)
            : req.body.wholesalePricing;
          // Convert string numbers to actual numbers
          if (Array.isArray(pricing)) {
            productData.wholesalePricing = pricing.map(range => ({
              minQuantity: Number(range.minQuantity),
              maxQuantity: Number(range.maxQuantity),
              pricePerUnit: Number(range.pricePerUnit)
            }));
            console.log('➕ [PRODUCT CREATE] Added wholesale pricing ranges:', productData.wholesalePricing.length);
          }
        } catch (e) {
          console.warn('➕ [PRODUCT CREATE] Failed to parse wholesalePricing:', e.message);
        }
      }
    }

    // If this is a vendor request, assign the vendor to the product
    if (req.vendor) {
      productData.vendor = req.vendor.id;
      console.log(`✅ Product will be assigned to vendor: ${req.vendor.id}`);
    } else {
      console.log(`✅ Product will be created as admin product (no vendor)`);
    }

    // Handle file uploads
    console.log('🔍 [DEBUG] Raw req.files received:', JSON.stringify(req.files, null, 2));
    console.log('🔍 [DEBUG] req.files?.image:', req.files?.image);
    console.log('🔍 [DEBUG] req.files?.images:', req.files?.images);
    
    // Helper to normalize filename extension to lowercase
    const normalizeFilename = (filename) => {
      const ext = path.extname(filename);
      return filename.replace(ext, ext.toLowerCase());
    };
    
    const images = req.files?.images ? req.files.images.map(file => normalizeFilename(file.filename)) : [];
    const video = req.files?.video ? normalizeFilename(req.files.video[0].filename) : null;
    const primaryImage = req.files?.image ? normalizeFilename(req.files.image[0].filename) : null;

    console.log('📸 [PRODUCT CREATE] Image processing:', {
      primaryImage,
      multipleImagesCount: images.length,
      videoFile: !!video,
      imagesArray: images
    });

    // Set image fields with correct priority: Primary image takes precedence
    if (primaryImage) {
      // Use the dedicated primary image
      productData.image = primaryImage;
      console.log('✅ [PRODUCT CREATE] Using dedicated primary image:', primaryImage);
    } else if (images.length > 0) {
      // Fallback to first multiple image if no primary image provided
      productData.image = images[0];
      console.log('⚠️ [PRODUCT CREATE] No primary image provided, using first multiple image:', images[0]);
    }
    
    // Always set the multiple images array
    if (images.length > 0) {
      productData.images = images;
      console.log('✅ [PRODUCT CREATE] Set multiple images:', images.length);
    }
    
    if (video) {
      productData.video = video;
    }

    const product = new Product(productData);
    await product.save();

    // Create inventory record for vendor products
    if (req.vendor) {
      try {
        const inventoryData = {
          product: product._id,
          vendor: req.vendor.id,
          currentStock: parseInt(stock) || 0,
          lowStockThreshold: 10,
          reorderPoint: 20,
          reorderQuantity: 50,
          costPrice: parseFloat(price) * 0.7 // Default cost price (70% of selling price)
        };

        const inventory = new Inventory(inventoryData);
        await inventory.save();
      } catch (inventoryError) {
        console.error('Error creating inventory record:', inventoryError);
        // Don't fail the product creation if inventory creation fails
      }
    }

    // Clear Mongoose's internal model cache after adding a product
    Product.collection.conn.db.command({ refreshSessions: 1 });
    
    // Transform response
    const transformedProduct = transformProductImages(product.toObject());

    res.status(201).json({
      success: true,
      message: 'Product added successfully',
      product: transformedProduct
    });
  } catch (error) {
    console.error('Error adding product:', error);
    res.status(400).json({
      success: false,
      message: 'Failed to add product',
      error: error.message
    });
  }
};

// Update product
const updateProduct = async (req, res) => {
  try {
    const productId = req.params.id;
    let updates = stripComputedFields({ ...req.body }); // ratings and sales are derived

    console.log('🔄 [PRODUCT UPDATE] Starting product update for ID:', productId);
    console.log('🔄 [PRODUCT UPDATE] Raw updates received:', updates);

    // ============= PARSE WHOLESALE FIELDS FIRST (BEFORE ANY OTHER PROCESSING) =============
    // This must happen immediately to avoid Mongoose validation errors
    if (updates.wholesaleAvailable !== undefined) {
      console.log('🔄 [WHOLESALE] Processing wholesale fields...');
      updates.wholesaleAvailable = updates.wholesaleAvailable === true || updates.wholesaleAvailable === 'true';
      
      if (updates.wholesaleAvailable) {
        // Parse wholesaleContact
        if (updates.wholesaleContact && typeof updates.wholesaleContact === 'string') {
          try {
            updates.wholesaleContact = JSON.parse(updates.wholesaleContact);
            console.log('🔄 [WHOLESALE] Parsed contact:', updates.wholesaleContact);
          } catch (e) {
            console.error('❌ [WHOLESALE] Failed to parse contact:', e.message);
            updates.wholesaleContact = {};
          }
        }
        
        // Parse wholesalePricing - MUST convert string to array BEFORE Mongoose sees it
        if (updates.wholesalePricing) {
          try {
            let pricing = updates.wholesalePricing;
            console.log('🔄 [WHOLESALE] Raw pricing type:', typeof pricing);
            
            if (typeof pricing === 'string') {
              pricing = JSON.parse(pricing);
              console.log('🔄 [WHOLESALE] Parsed pricing:', pricing);
            }
            
            if (Array.isArray(pricing)) {
              updates.wholesalePricing = pricing.map(range => ({
                minQuantity: Number(range.minQuantity),
                maxQuantity: Number(range.maxQuantity),
                pricePerUnit: Number(range.pricePerUnit)
              }));
              console.log('✅ [WHOLESALE] Final pricing:', updates.wholesalePricing);
            } else {
              updates.wholesalePricing = [];
            }
          } catch (e) {
            console.error('❌ [WHOLESALE] Failed to parse pricing:', e.message);
            updates.wholesalePricing = [];
          }
        }
      } else {
        updates.wholesaleContact = {};
        updates.wholesalePricing = [];
      }
    }
    // ============= END WHOLESALE PARSING =============

    // Handle mainCategory - convert string to ObjectId by looking up Category
    if (updates.mainCategory !== undefined) {
      if (typeof updates.mainCategory === 'string') {
        console.log('🔄 [PRODUCT UPDATE] Looking up mainCategory:', updates.mainCategory);
        const Category = require('../models/Category');
        const category = await Category.findOne({ name: updates.mainCategory.trim() });
        if (category) {
          updates.mainCategory = [category._id];
          console.log('🔄 [PRODUCT UPDATE] Found mainCategory ObjectId:', category._id);
        } else {
          console.warn('🔄 [PRODUCT UPDATE] mainCategory not found, removing field');
          delete updates.mainCategory;
        }
      } else if (Array.isArray(updates.mainCategory)) {
        // Handle array of strings
        const Category = require('../models/Category');
        const categoryIds = [];
        for (const categoryName of updates.mainCategory) {
          if (typeof categoryName === 'string') {
            const category = await Category.findOne({ name: categoryName.trim() });
            if (category) {
              categoryIds.push(category._id);
            }
          } else {
            // Already ObjectId
            categoryIds.push(categoryName);
          }
        }
        updates.mainCategory = categoryIds;
      }
    }

    // Handle subCategory - convert string to ObjectId by looking up Category
    if (updates.subCategory !== undefined) {
      if (typeof updates.subCategory === 'string') {
        console.log('🔄 [PRODUCT UPDATE] Looking up subCategory:', updates.subCategory);
        const Category = require('../models/Category');
        const category = await Category.findOne({ name: updates.subCategory.trim() });
        if (category) {
          updates.subCategory = [category._id];
          console.log('🔄 [PRODUCT UPDATE] Found subCategory ObjectId:', category._id);
        } else {
          console.warn('🔄 [PRODUCT UPDATE] subCategory not found, removing field');
          delete updates.subCategory;
        }
      } else if (Array.isArray(updates.subCategory)) {
        // Handle array of strings
        const Category = require('../models/Category');
        const categoryIds = [];
        for (const categoryName of updates.subCategory) {
          if (typeof categoryName === 'string') {
            const category = await Category.findOne({ name: categoryName.trim() });
            if (category) {
              categoryIds.push(category._id);
            }
          } else {
            // Already ObjectId
            categoryIds.push(categoryName);
          }
        }
        updates.subCategory = categoryIds;
      }
    }

    // Handle legacy 'category' field the same way
    if (updates.category !== undefined) {
      if (typeof updates.category === 'string') {
        console.log('🔄 [PRODUCT UPDATE] Looking up category:', updates.category);
        const Category = require('../models/Category');
        const category = await Category.findOne({ name: updates.category.trim() });
        if (category) {
          updates.category = [category._id];
          console.log('🔄 [PRODUCT UPDATE] Found category ObjectId:', category._id);
        } else {
          console.warn('🔄 [PRODUCT UPDATE] category not found, removing field');
          delete updates.category;
        }
      }
    }

    // Handle other fields
    if (updates.keywords && typeof updates.keywords === 'string') {
      updates.keywords = updates.keywords.split(',').map(k => k.trim());
    }
    if (updates.tags && typeof updates.tags === 'string') {
      updates.tags = updates.tags.split(',').map(t => t.trim());
    }
    
    // Handle size fields
    if (updates.hasSizes !== undefined) {
      if (updates.hasSizes === true || updates.hasSizes === 'true') {
        updates.hasSizes = true;
        // Parse availableSizes
        if (updates.availableSizes) {
          if (typeof updates.availableSizes === 'string') {
            try {
              const parsed = JSON.parse(updates.availableSizes);
              // Ensure it's an array of strings, not an array containing a stringified array
              updates.availableSizes = Array.isArray(parsed) ? parsed : [parsed];
              console.log('🔄 [PRODUCT UPDATE] Parsed availableSizes:', updates.availableSizes);
            } catch (e) {
              // If JSON parse fails, try comma-separated string
              updates.availableSizes = updates.availableSizes.split(',').map(s => s.trim());
              console.log('🔄 [PRODUCT UPDATE] CSV parsed availableSizes:', updates.availableSizes);
            }
          } else if (Array.isArray(updates.availableSizes)) {
            updates.availableSizes = updates.availableSizes;
            console.log('🔄 [PRODUCT UPDATE] Array availableSizes:', updates.availableSizes);
          }
        } else {
          updates.availableSizes = [];
        }
        
        // Parse sizeStock and convert to Map
        if (updates.sizeStock) {
          if (typeof updates.sizeStock === 'string') {
            try {
              const parsed = JSON.parse(updates.sizeStock);
              // Convert plain object to Map
              updates.sizeStock = new Map(Object.entries(parsed));
              console.log('🔄 [PRODUCT UPDATE] Parsed sizeStock:', updates.sizeStock);
            } catch (e) {
              console.warn('🔄 [PRODUCT UPDATE] Failed to parse sizeStock');
              updates.sizeStock = new Map();
            }
          } else if (typeof updates.sizeStock === 'object' && !(updates.sizeStock instanceof Map)) {
            // Convert plain object to Map
            updates.sizeStock = new Map(Object.entries(updates.sizeStock));
            console.log('🔄 [PRODUCT UPDATE] Object sizeStock converted to Map:', updates.sizeStock);
          }
        } else {
          updates.sizeStock = new Map();
        }
      } else {
        updates.hasSizes = false;
        updates.availableSizes = [];
        updates.sizeStock = new Map();
      }
    }
    
    if (updates.specifications && typeof updates.specifications === 'string') {
      try {
        updates.specifications = JSON.parse(updates.specifications);
      } catch (e) {
        console.warn('🔄 [PRODUCT UPDATE] Failed to parse specifications, keeping as string');
        updates.specifications = updates.specifications;
      }
    }

    // Convert price and stock to numbers
    if (updates.price !== undefined) updates.price = parseFloat(updates.price);
    if (updates.stock !== undefined) {
      updates.stock = parseInt(updates.stock);
    }

    // Handle file uploads
    console.log('🔍 [DEBUG UPDATE] Raw req.files received:', JSON.stringify(req.files, null, 2));
    console.log('🔍 [DEBUG UPDATE] req.files?.image:', req.files?.image);
    console.log('🔍 [DEBUG UPDATE] req.files?.images:', req.files?.images);
    
    // Helper to normalize filename extension to lowercase
    const normalizeFilename = (filename) => {
      const ext = path.extname(filename);
      return filename.replace(ext, ext.toLowerCase());
    };
    
    const images = req.files?.images ? req.files.images.map(file => normalizeFilename(file.filename)) : undefined;
    const video = req.files?.video ? normalizeFilename(req.files.video[0].filename) : undefined;
    const primaryImage = req.files?.image ? normalizeFilename(req.files.image[0].filename) : undefined;

    console.log('📸 [PRODUCT UPDATE] Image processing:', {
      primaryImage,
      multipleImagesCount: images?.length || 0,
      videoFile: !!video,
      imagesArray: images
    });

    // Update image fields if new files were uploaded with correct priority
    if (primaryImage) {
      // Use the dedicated primary image
      updates.image = primaryImage;
      console.log('✅ [PRODUCT UPDATE] Using dedicated primary image:', primaryImage);
    } else if (images && images.length > 0) {
      // Fallback to first multiple image if no primary image provided
      updates.image = images[0];
      console.log('⚠️ [PRODUCT UPDATE] No primary image provided, using first multiple image:', images[0]);
    }
    
    // Update multiple images array if provided
    if (images && images.length > 0) {
      updates.images = images;
      console.log('✅ [PRODUCT UPDATE] Set multiple images:', images.length);
    }

    console.log('📸 [UPDATE] Final image updates:', { primary: updates.image, all: updates.images });
    
    // Delete old images if they exist
    if (primaryImage || (images && images.length > 0)) {
      const oldProduct = await Product.findById(productId);
      if (oldProduct) {
        // Delete old primary image
        if (oldProduct.image) {
          const oldImagePath = path.join(__dirname, '../uploads', oldProduct.image);
          try {
            if (fs.existsSync(oldImagePath)) {
              fs.unlinkSync(oldImagePath);
              console.log('✅ [UPDATE] Successfully deleted old primary image');
            }
          } catch (error) {
            console.error('❌ [UPDATE] Error deleting old primary image:', error);
          }
        }
        
        // Delete old additional images
        if (oldProduct.images && Array.isArray(oldProduct.images)) {
          for (const oldImg of oldProduct.images) {
            if (oldImg && oldImg !== updates.image) { // Don't delete if it's the new primary
              const oldImgPath = path.join(__dirname, '../uploads', oldImg);
              try {
                if (fs.existsSync(oldImgPath)) {
                  fs.unlinkSync(oldImgPath);
                  console.log('✅ [UPDATE] Successfully deleted old additional image');
                }
              } catch (error) {
                console.error('❌ [UPDATE] Error deleting old additional image:', error);
              }
            }
          }
        }
      }
    }
    
    if (video !== undefined) {
      updates.video = video;
      console.log('🎥 [UPDATE] New video:', video);
      
      // Delete old video if it exists
      const oldProduct = await Product.findById(productId);
      if (oldProduct && oldProduct.video) {
        const oldVideoPath = path.join(__dirname, '../uploads', oldProduct.video);
        try {
          if (fs.existsSync(oldVideoPath)) {
            fs.unlinkSync(oldVideoPath);
            console.log('✅ [UPDATE] Successfully deleted old video');
          }
        } catch (error) {
          console.error('❌ [UPDATE] Error deleting old video:', error);
        }
      }
    }

    const product = await Product.findByIdAndUpdate(
      productId,
      updates,
      { new: true, runValidators: true }
    );

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    console.log('✅ Product updated successfully. New stock:', product.stock);

    // Transform response
    const transformedProduct = transformProductImages(product.toObject());

    res.json({
      success: true,
      message: 'Product updated successfully',
      product: transformedProduct
    });
  } catch (error) {
    console.error('Error updating product:', error);
    res.status(400).json({
      success: false,
      message: 'Failed to update product',
      error: error.message
    });
  }
};

// Delete product
const deleteProduct = async (req, res) => {
  try {
    const productId = req.params.id;

    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Delete image file
    if (product.image) {
      const imagePath = path.join('./uploads', product.image);
      if (fs.existsSync(imagePath)) {
        fs.unlinkSync(imagePath);
      }
    }

    // Soft delete by setting isActive to false
    await Product.findByIdAndUpdate(productId, { isActive: false });

    res.json({
      success: true,
      message: 'Product deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting product:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete product',
      error: error.message
    });
  }
};

// Get featured products
const getFeaturedProducts = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 8;
    
    const products = await Product.find({
      isActive: true,
      stock: { $gt: 100, $lt: 200 }  // Filter products with stock between 100 and 200
    })
    .sort({ salesCount: -1, rating: -1, reviewCount: -1 })
    .limit(limit)
    .lean();

    const transformedProducts = products.map(transformProductImages);

    res.json({
      success: true,
      products: transformedProducts
    });
  } catch (error) {
    console.error('Error fetching featured products:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch featured products',
      error: error.message
    });
  }
};

// Search products
const searchProducts = async (req, res) => {
  try {
    const { sort, category, minPrice, maxPrice } = req.query;
    // Admin pickers send ?query=, the shop sends ?q=
    const query = String(req.query.q || req.query.query || '').trim();
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    console.log('🔍 [SEARCH] Starting search with query:', query);

    if (!query) {
      return res.status(400).json({
        success: false,
        message: 'Search query is required'
      });
    }

    const queryRegex = new RegExp(escapeRegex(String(query).slice(0, 80)), 'i');

    // Build search filter - only search string fields, not ObjectId references
    let filter = {
      isActive: true,
      $or: [
        { title: queryRegex },
        { description: queryRegex },
        { brand: queryRegex },
        { keywords: { $in: [queryRegex] } },
        { tags: { $in: [queryRegex] } }
      ]
    };

    // Add category filter if specified
    if (category && category !== 'all') {
      filter.mainCategory = category;
    }

    // Add price range filters
    if (minPrice || maxPrice) {
      filter.price = {};
      if (minPrice) filter.price.$gte = parseFloat(minPrice);
      if (maxPrice) filter.price.$lte = parseFloat(maxPrice);
    }

    // Build sort option
    let sortOption = { createdAt: -1 }; // Default to newest
    if (sort) {
      switch (sort) {
        case 'price':
        case 'price-low':
          sortOption = { price: 1 };
          break;
        case 'price-high':
          sortOption = { price: -1 };
          break;
        case 'name':
          sortOption = { title: 1 };
          break;
        case 'rating':
          sortOption = { rating: -1, reviewCount: -1 };
          break;
        case 'newest':
        default:
          sortOption = { createdAt: -1 };
          break;
      }
    }

    console.log('🔍 [SEARCH] Filter:', JSON.stringify(filter));
    console.log('🔍 [SEARCH] Sort:', sortOption);

    // First, try to search in categories by name and get their ObjectIds
    let categoryIds = [];
    try {
      const Category = require('../models/Category');
      const matchingCategories = await Category.find({
        name: queryRegex
      }).select('_id');
      categoryIds = matchingCategories.map(cat => cat._id);
      console.log('🔍 [SEARCH] Found matching category IDs:', categoryIds.length);
    } catch (error) {
      console.log('⚠️ [SEARCH] Category search failed:', error.message);
    }

    // Add category search to the filter if we found matching categories
    if (categoryIds.length > 0) {
      filter.$or.push(
        { category: { $in: categoryIds } },
        { mainCategory: { $in: categoryIds } },
        { subCategory: { $in: categoryIds } }
      );
      console.log('🔍 [SEARCH] Added category search to filter');
    }

    // Execute search query
    const products = await Product.find(filter)
      .populate('vendor', 'businessName email contactPhone rating')
      .populate('mainCategory', 'name')
      .populate('subCategory', 'name')
      .populate('category', 'name')
      .sort(sortOption)
      .skip(skip)
      .limit(limit)
      .lean();

    // Get total count for pagination
    const totalResults = await Product.countDocuments(filter);
    const totalPages = Math.ceil(totalResults / limit);

    console.log(`🔍 [SEARCH] Found ${totalResults} results, showing page ${page}/${totalPages}`);

    // Transform product images
    const transformedProducts = products.map(transformProductImages);

    res.json({
      success: true,
      products: transformedProducts,
      totalResults,
      currentPage: page,
      totalPages: Math.ceil(totalResults / limit),
      query
    });
  } catch (error) {
    console.error('Error searching products:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to search products',
      error: error.message
    });
  }
};

// Get products by category
const getProductsByCategory = async (req, res) => {
  try {
    const categoryName = req.params.categoryName || req.params.category;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    // Find category by name to get ObjectId
    const Category = require('../models/Category');
    const category = await Category.findOne({ name: categoryName });
    
    if (!category) {
      return res.status(404).json({
        success: false,
        message: `Category "${categoryName}" not found`
      });
    }

    // Find products that have this category in any of their category fields
    const filter = {
      $or: [
        { mainCategory: { $in: [category._id] } },
        { subCategory: { $in: [category._id] } },
        { category: { $in: [category._id] } }
      ]
    };

    const products = await Product.find(filter)
      .populate('vendor', 'businessName email contactPhone rating')
      .populate('mainCategory', 'name')
      .populate('subCategory', 'name')
      .populate('category', 'name')
      .skip(skip)
      .limit(limit)
      .lean();

    const totalProducts = await Product.countDocuments(filter);

    // Helper to add prefix only if needed
    const addUploadPrefix = (imagePath) => {
      if (!imagePath) return null;
      if (imagePath.startsWith('/uploads/')) return imagePath;
      if (imagePath.startsWith('uploads/')) return `/${imagePath}`;
      return `/uploads/products/${imagePath}`;
    };

    const transformedProducts = products.map(product => ({
      ...product,
      image: addUploadPrefix(product.image),
      images: product.images ? product.images.map(img => addUploadPrefix(img)) : []
    }));

    res.json({
      success: true,
      products: transformedProducts,
      totalProducts,
      currentPage: page,
      totalPages: Math.ceil(totalProducts / limit),
      category: categoryName
    });
  } catch (error) {
    console.error('Error fetching products by category:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch products by category',
      error: error.message
    });
  }
};

// Get categories
const getCategories = async (req, res) => {
  try {
    const categories = await Product.aggregate([
      // Remove isActive filter to show all categories
      { $unwind: '$mainCategory' },
      {
        $group: {
          _id: '$mainCategory',
          count: { $sum: 1 },
          subCategories: { $addToSet: '$subCategory' }
        }
      },
      {
        $project: {
          _id: 0,
          name: '$_id',
          count: 1,
          subCategories: {
            $reduce: {
              input: '$subCategories',
              initialValue: [],
              in: {
                $setUnion: ['$$value', '$$this']
              }
            }
          }
        }
      },
      { $sort: { name: 1 } }
    ]);

    // Get unique subcategories across all categories
    const allSubCategories = await Product.aggregate([
      // Remove isActive filter to show all subcategories
      { $unwind: '$subCategory' },
      {
        $group: {
          _id: '$subCategory',
          count: { $sum: 1 }
        }
      },
      {
        $project: {
          _id: 0,
          name: '$_id',
          count: 1,
          type: 'subcategory'
        }
      },
      { $sort: { name: 1 } }
    ]);

    res.json({
      success: true,
      categories: categories,
      subcategories: allSubCategories
    });
  } catch (error) {
    console.error('Error fetching categories:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch categories',
      error: error.message
    });
  }
};

// Get new arrivals (most recently added products)
const getTrendingProducts = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 20; // Default limit of 20 products
    
    const products = await Product.find({
      isActive: true
    })
    .sort({ createdAt: -1 })  // Sort by creation date in descending order
    .limit(Math.min(limit, 20))  // Ensure we never return more than 20 products
    .lean();

    const transformedProducts = products.map(transformProductImages);

    res.json({
      success: true,
      products: transformedProducts
    });
  } catch (error) {
    console.error('Error fetching new arrivals:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch new arrivals',
      error: error.message
    });
  }
};

// Additional compatibility functions
const getNewArrivals = getFeaturedProducts;
const getProductsByMainCategory = getProductsByCategory;
const getProductsBySubCategory = getProductsByCategory;

// Stock Management Functions

// Get low stock products (admin)
const getLowStockProducts = async (req, res) => {
  try {
    const threshold = parseInt(req.query.threshold) || 5;
    const result = await StockManager.getLowStockProducts(threshold);
    
    res.json(result);
  } catch (error) {
    console.error('Error getting low stock products:', error);
    res.status(500).json({
      success: false,
      message: 'Error getting low stock products',
      error: error.message
    });
  }
};

// Get stock summary for dashboard
const getStockSummary = async (req, res) => {
  try {
    const result = await StockManager.getStockSummary();
    
    res.json(result);
  } catch (error) {
    console.error('Error getting stock summary:', error);
    res.status(500).json({
      success: false,
      message: 'Error getting stock summary',
      error: error.message
    });
  }
};

// Update product stock (admin)
const updateProductStock = async (req, res) => {
  try {
    const { id } = req.params;
    const { stock } = req.body;
    
    if (typeof stock !== 'number' || stock < 0) {
      return res.status(400).json({
        success: false,
        message: 'Stock must be a non-negative number'
      });
    }
    
    const result = await StockManager.updateStock(id, stock);
    
    res.json(result);
  } catch (error) {
    console.error('Error updating stock:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating stock',
      error: error.message
    });
  }
};

// Get premium products (stock < 50)
const getPremiumProducts = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 8;
    
    const products = await Product.find({
      isActive: true,
      stock: { $lt: 50 }
    })
    .sort({ price: -1, rating: -1, reviewCount: -1 }) // Sort by price descending and then by rating
    .limit(limit)
    .lean();

    const transformedProducts = products.map(transformProductImages);

    res.json({
      success: true,
      products: transformedProducts
    });
  } catch (error) {
    console.error('Error fetching premium products:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch premium products',
      error: error.message
    });
  }
};

// Get wholesale products
const getWholesaleProducts = async (req, res) => {
  try {
    const { 
      category,
      mainCategory,
      subCategory,
      search,
      minPrice,
      maxPrice,
      page = 1,
      limit = 20,
      sort = '-createdAt'
    } = req.query;

    // Build query
    const query = {
      wholesaleAvailable: true,
      isActive: true,
      isVisible: true
    };

    // Category filters
    if (category) {
      query.category = category;
    }
    if (mainCategory) {
      query.mainCategory = mainCategory;
    }
    if (subCategory) {
      query.subCategory = subCategory;
    }

    // Search filter
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { 'wholesaleContact.supplierName': { $regex: search, $options: 'i' } }
      ];
    }

    // Price filter
    if (minPrice || maxPrice) {
      query.price = {};
      if (minPrice) query.price.$gte = Number(minPrice);
      if (maxPrice) query.price.$lte = Number(maxPrice);
    }

    // Calculate pagination
    const skip = (page - 1) * limit;

    // Fetch products
    const products = await Product.find(query)
      .populate('category', 'name displayName')
      .populate('mainCategory', 'name displayName')
      .populate('subCategory', 'name displayName')
      .sort(sort)
      .skip(skip)
      .limit(Number(limit))
      .lean();

    // Count total
    const total = await Product.countDocuments(query);

    res.json({
      success: true,
      products,
      pagination: {
        total,
        page: Number(page),
        pages: Math.ceil(total / limit),
        limit: Number(limit)
      }
    });

  } catch (error) {
    console.error('Error fetching wholesale products:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch wholesale products',
      error: error.message
    });
  }
};

module.exports = {
  getAllProducts,
  getProductById,
  getProduct, // New SEO-friendly endpoint
  addProduct,
  updateProduct,
  deleteProduct,
  getFeaturedProducts,
  getPremiumProducts, // Added premium products
  getWholesaleProducts, // Added wholesale products
  searchProducts,
  getProductsByCategory,
  getCategories,
  getTrendingProducts,
  getNewArrivals,
  getProductsByMainCategory,
  getProductsBySubCategory,
  getLowStockProducts,
  getStockSummary,
  updateProductStock,
  upload
};
