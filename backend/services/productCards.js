/** What every storefront product card needs, shared by the homepage and recommendations. */
const path = require('path');
const fs = require('fs');

// Everything a product card shows, and only products customers can buy.
const CARD_FIELDS = 'title slug price originalPrice discount image stock rating reviewCount salesCount hasSizes shipping';
const PUBLIC_PRODUCT = {
  isActive: { $ne: false },
  isVisible: { $ne: false },
  $or: [{ approvalStatus: 'approved' }, { approvalStatus: { $exists: false } }, { approvalStatus: null }]
};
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
    
    if (checkFileExists(absolutePath)) {
      result.avif[size] = relativePath;
    }
  });
  
  return result;
};

/** Adds the resized image variants the frontend picks from. */
const withCardImage = (product) => {
  let image = product.image || null;
  if (image && image.startsWith('uploads/')) image = `/${image}`;
  else if (image && !/^(\/uploads\/|https?:)/.test(image)) image = `/uploads/products/${image}`;
  return { ...product, image, optimizedImage: getOptimizedImagePaths(image) };
};

module.exports = { CARD_FIELDS, PUBLIC_PRODUCT, getOptimizedImagePaths, withCardImage };
