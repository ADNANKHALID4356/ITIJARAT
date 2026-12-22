const Review = require('../models/Review');
const Product = require('../models/Product');
const Order = require('../models/Order');

/** Recompute a product's public rating from its approved reviews. */
const refreshProductRating = async (productId) => {
  const [stats] = await Review.aggregate([
    { $match: { product: productId, status: 'approved' } },
    { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } }
  ]);
  await Product.updateOne(
    { _id: productId },
    { $set: { rating: stats ? Math.round(stats.average * 10) / 10 : 0, reviewCount: stats ? stats.count : 0 } },
    { timestamps: false }
  );
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Orders are linked to customers by email. */
const hasReceivedProduct = async (email, productId) => {
  if (!email) return false;
  const found = await Order.exists({
    email: new RegExp(`^${escapeRegex(email)}$`, 'i'),
    $or: [
      { status: 'delivered', 'cart.productId': productId },
      { cart: { $elemMatch: { productId, status: 'delivered' } } }
    ]
  });
  return Boolean(found);
};

/** "Ayesha Khan" -> "Ayesha K.": never publish a customer's full name. */
const publicName = (user) => {
  const parts = `${user.firstName || user.name || ''} ${user.lastName || ''}`.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Customer';
  return (parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0]).slice(0, 60);
};

module.exports = { refreshProductRating, hasReceivedProduct, publicName };
