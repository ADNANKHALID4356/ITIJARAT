const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
  title: { 
    type: String, 
    required: [true, 'Product title is required'],
    trim: true,
    maxlength: [200, 'Title cannot be longer than 200 characters']
  },
  description: { 
    type: String, 
    required: [true, 'Product description is required'],
    trim: true,
    maxlength: [2000, 'Description cannot be longer than 2000 characters']
  },
  price: { 
    type: Number, 
    required: [true, 'Product price is required'],
    min: [0, 'Price cannot be negative']
  },
  originalPrice: {
    type: Number,
    default: null
  },
  discount: {
    type: Number,
    default: 0,
    min: [0, 'Discount cannot be negative'],
    max: [100, 'Discount cannot be more than 100%']
  },
  // Set while an admin discount campaign applies; keeps the prices to restore (services/promotions.js)
  promotion: {
    type: new mongoose.Schema({
      campaign: { type: mongoose.Schema.Types.ObjectId, ref: 'Promotion' },
      name: String,
      type: { type: String, enum: ['percent', 'fixed'] },
      value: Number,
      endsAt: Date,
      basePrice: Number,
      baseOriginalPrice: Number,
      baseDiscount: Number
    }, { _id: false }),
    default: undefined
  },
  image: {
    type: String,
    required: false,
    default: 'placeholder-image.jpg'
  },
  images: [{
    type: String
  }],
  video: {
    type: String,
    required: false,
    default: null
  },
  category: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: [true, 'Product category is required']
  }],
  mainCategory: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category'
  }],
  subCategory: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category'
  }],
  brand: {
    type: String,
    trim: true
  },
  tags: [{
    type: String,
    trim: true
  }],
  keywords: [{
    type: String,
    trim: true
  }],
  // SEO Fields
  slug: {
    type: String,
    unique: true,
    sparse: true,
    trim: true,
    lowercase: true,
    maxlength: [100, 'Slug cannot be longer than 100 characters']
  },
  metaTitle: {
    type: String,
    trim: true,
    maxlength: [60, 'Meta title cannot be longer than 60 characters']
  },
  metaDescription: {
    type: String,
    trim: true,
    maxlength: [160, 'Meta description cannot be longer than 160 characters']
  },
  altText: {
    type: String,
    trim: true,
    maxlength: [125, 'Alt text cannot be longer than 125 characters']
  },
  // Enhanced image handling with SEO
  imageAltTexts: [{
    filename: String,
    altText: String,
    keywords: [String]
  }],
  // SEO Keywords specific for search optimization
  seoKeywords: [{
    type: String,
    trim: true,
    lowercase: true
  }],
  // Canonical URL for duplicate content prevention
  canonicalUrl: {
    type: String,
    trim: true
  },
  // Schema.org structured data type
  schemaType: {
    type: String,
    default: 'Product',
    enum: ['Product', 'DigitalProduct', 'SoftwareApplication']
  },
  features: [{
    name: { type: String, required: true },
    value: { type: String, required: true }
  }],
  specifications: [{
    name: { type: String, required: true },
    value: { type: String, required: true }
  }],
  stock: {
    type: Number,
    default: 0,
    min: [0, 'Stock cannot be negative']
  },
  sku: {
    type: String,
    unique: true,
    sparse: true
  },
  vendorSku: {
    type: String,
    sparse: true
  },
  weight: {
    type: Number,
    min: [0, 'Weight cannot be negative']
  },
  shipping: {
    type: Number,
    min: [0, 'Shipping cost cannot be negative'],
    default: 0
  },
  dimensions: {
    length: Number,
    width: Number,
    height: Number
  },
  // Size functionality - Optional for products
  hasSizes: {
    type: Boolean,
    default: false
  },
  availableSizes: [{
    type: String,
    enum: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'],
    trim: true
  }],
  // Stock per size (only used when hasSizes is true)
  sizeStock: {
    type: Map,
    of: Number,
    default: new Map()
  },
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor',
    default: null
  },
  isActive: {
    type: Boolean,
    default: true
  },
  isVisible: {
    type: Boolean,
    default: true
  },
  isFeatured: {
    type: Boolean,
    default: false
  },
  views: {
    type: Number,
    default: 0
  },
  // Computed from approved reviews (services/reviewService.js) - never set by hand
  rating: { type: Number, default: 0, min: 0, max: 5 },
  reviewCount: { type: Number, default: 0, min: 0 },
  // Sales shown to customers = autoSalesCount + manualSalesCount (services/salesCounter.js).
  // None of these may be set from a product form (utils/productWriteGuard.js).
  salesCount: { type: Number, default: 0, min: 0 },
  // Units in delivered orders, recalculated from the orders - never set by hand
  autoSalesCount: { type: Number, default: 0, min: 0 },
  // Units an admin recorded as sold outside the website
  manualSalesCount: {
    type: Number,
    default: 0,
    min: [0, 'Sold units cannot be negative'],
    max: [1000000, 'Sold units must be 1,000,000 or fewer'],
    validate: { validator: Number.isInteger, message: 'Sold units must be a whole number' }
  },
  // Last 20 changes to manualSalesCount, newest first
  manualSalesLog: {
    type: [{
      _id: false,
      from: Number,
      to: Number,
      reason: { type: String, maxlength: 200 },
      by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      at: Date
    }],
    default: undefined
  },
  salesCountUpdatedAt: { type: Date },
  totalRevenue: {
    type: Number,
    default: 0
  },
  lowStockThreshold: {
    type: Number,
    default: 10
  },
  // Wholesale functionality
  wholesaleAvailable: {
    type: Boolean,
    default: false
  },
  wholesaleContact: {
    supplierName: {
      type: String,
      trim: true
    },
    whatsappNumber: {
      type: String,
      trim: true
    },
    contactNumber: {
      type: String,
      trim: true
    },
    email: {
      type: String,
      trim: true,
      lowercase: true
    },
    minimumOrderQuantity: {
      type: String,
      trim: true
    },
    deliveryAreas: [{
      type: String,
      trim: true
    }]
  },
  wholesalePricing: [{
    minQuantity: {
      type: Number,
      required: true,
      min: 1
    },
    maxQuantity: {
      type: Number,
      required: true,
      min: 1
    },
    pricePerUnit: {
      type: Number,
      required: true,
      min: 0
    }
  }],
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true,
  toJSON: { 
    virtuals: true,
    transform: function(doc, ret) {
      // Convert Map to plain object for JSON serialization
      if (ret.sizeStock instanceof Map) {
        ret.sizeStock = Object.fromEntries(ret.sizeStock);
      }
      return ret;
    }
  },
  toObject: { 
    virtuals: true,
    transform: function(doc, ret) {
      // Convert Map to plain object
      if (ret.sizeStock instanceof Map) {
        ret.sizeStock = Object.fromEntries(ret.sizeStock);
      }
      return ret;
    }
  }
});

// Virtual for product source identification
productSchema.virtual('productSource').get(function() {
  if (this.vendor) {
    return 'vendor';
  } else {
    return 'admin'; // International Tijarat
  }
});

// Virtual for source display name
productSchema.virtual('sourceDisplayName').get(function() {
  if (this.vendor && this.vendor.businessName) {
    return this.vendor.businessName;
  } else if (this.vendor) {
    return 'Vendor Product';
  } else {
    return 'International Tijarat';
  }
});

// Virtual for stock status
productSchema.virtual('stockStatus').get(function() {
  if (this.stock === 0) return 'out-of-stock';
  if (this.stock <= 10) return 'low-stock';
  return 'in-stock';
});

// Virtual for category path
productSchema.virtual('categoryPath').get(function() {
  if (this.category && this.category.length > 0) {
    return this.category.map(cat => {
      if (typeof cat === 'object' && cat.name) {
        return cat.name;
      }
      return cat;
    }).join(' > ');
  }
  return 'Uncategorized';
});

// Virtual for discounted price
productSchema.virtual('discountedPrice').get(function() {
  if (this.discount > 0) {
    return this.price * (1 - this.discount / 100);
  }
  return this.price;
});

// Index for better query performance
productSchema.index({ title: 'text', description: 'text' });
productSchema.index({ vendor: 1 });
productSchema.index({ 'promotion.campaign': 1 }, { sparse: true });
productSchema.index({ category: 1 });
productSchema.index({ mainCategory: 1 });
productSchema.index({ subCategory: 1 });
productSchema.index({ isActive: 1, isVisible: 1 });
productSchema.index({ createdAt: -1 });
// SEO Indexes
productSchema.index({ seoKeywords: 1 });
productSchema.index({ 'title': 'text', 'description': 'text', 'metaTitle': 'text', 'metaDescription': 'text' });
// Wholesale Index
productSchema.index({ wholesaleAvailable: 1, isActive: 1 });

// Update timestamp on save
productSchema.pre('save', function() {
  this.updatedAt = Date.now();
});

/*
 * Price edits while a discount campaign applies. Edit forms show the sale
 * price; sending it back unchanged must not make it the regular price, and a
 * new price is the new regular price with the campaign discount kept on top.
 */
const { promotedFields } = require('../utils/promotionMath');
const samePrice = (a, b) => a !== undefined && a !== null && a !== '' && Math.abs(Number(a) - Number(b)) < 0.005;

const resolvePromotedEdit = (current, incoming) => {
  const promo = current?.promotion;
  if (!promo?.campaign) return null;
  const has = (k) => incoming[k] !== undefined;
  if (!has('price') && !has('originalPrice')) return null;
  const base = { price: promo.basePrice, originalPrice: promo.baseOriginalPrice };
  if (has('price') && !samePrice(incoming.price, current.price)) base.price = Number(incoming.price);
  if (has('originalPrice') && !samePrice(incoming.originalPrice, current.originalPrice)) base.originalPrice = incoming.originalPrice === null || incoming.originalPrice === '' ? null : Number(incoming.originalPrice);
  return {
    ...promotedFields(base, promo),
    'promotion.basePrice': base.price,
    'promotion.baseOriginalPrice': base.originalPrice,
  };
};

const guardQueryPriceEdit = async function () {
  const update = this.getUpdate() || {};
  // Fields may be top-level or under $set (other hooks add $set.updatedAt)
  const set = update.$set || {};
  const read = (k) => (set[k] !== undefined ? set[k] : update[k]);
  const incoming = { price: read('price'), originalPrice: read('originalPrice') };
  if (incoming.price === undefined && incoming.originalPrice === undefined) return;
  const current = await this.model.findOne(this.getQuery()).select('price originalPrice promotion').lean();
  const fields = resolvePromotedEdit(current, incoming);
  if (!fields) return;
  for (const k of ['price', 'originalPrice', 'discount']) { delete update[k]; delete set[k]; }
  update.$set = { ...set, ...fields };
  this.setUpdate(update);
};
productSchema.pre('findOneAndUpdate', guardQueryPriceEdit);
productSchema.pre('updateOne', guardQueryPriceEdit);

productSchema.pre('save', function() {
  if (this.isNew || !this.promotion?.campaign || !(this.isModified('price') || this.isModified('originalPrice'))) return;
  // What is stored while the campaign applies follows from the base prices
  const shown = promotedFields({ price: this.promotion.basePrice, originalPrice: this.promotion.baseOriginalPrice }, this.promotion);
  const current = { price: shown.price, originalPrice: shown.originalPrice, promotion: this.promotion };
  const fields = resolvePromotedEdit(current, { price: this.isModified('price') ? this.price : undefined, originalPrice: this.isModified('originalPrice') ? this.originalPrice : undefined });
  if (!fields) return;
  this.price = fields.price;
  this.originalPrice = fields.originalPrice;
  this.discount = fields.discount;
  this.promotion.basePrice = fields['promotion.basePrice'];
  this.promotion.baseOriginalPrice = fields['promotion.baseOriginalPrice'];
});

// Auto-generate slug from title if not provided
productSchema.pre('save', async function() {
  if (this.isNew || this.isModified('title')) {
    if (!this.slug) {
      const { generateUniqueSlug } = require('../utils/seoUtils');
      try {
        this.slug = await generateUniqueSlug(this.title, this.constructor, this._id);
      } catch (error) {
        throw error;
      }
    }
  }
  
  // Auto-generate meta title and description if not provided
  if (this.isNew || this.isModified('title')) {
    if (!this.metaTitle) {
      this.metaTitle = this.title.length > 60 ? 
        this.title.substring(0, 57) + '...' : 
        this.title;
    }
  }
  
  if (this.isNew || this.isModified('description')) {
    if (!this.metaDescription && this.description) {
      const { generateMetaDescription } = require('../utils/seoUtils');
      this.metaDescription = generateMetaDescription(this.description);
    }
  }
  
  // Auto-generate alt text if not provided
  if (this.isNew || this.isModified('title')) {
    if (!this.altText) {
      const { generateAltText } = require('../utils/seoUtils');
      this.altText = generateAltText(this.title);
    }
  }
  
});

module.exports = mongoose.model('Product', productSchema);
