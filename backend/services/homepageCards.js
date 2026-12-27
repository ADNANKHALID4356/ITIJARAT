/**
 * The admin-managed category cards on the homepage ("Marble & Onyx Homeware"
 * with four subcategory tiles, and so on). Shared by GET /api/homepage/cards
 * and the homepage bundle (GET /api/homepage/all-data), so the homepage gets
 * them in its one request instead of a second, separately cached one.
 */
const HomepageCard = require('../models/HomepageCard');
const { getOptimizedImagePaths } = require('./productCards');

const loadHomepageCards = async () => {
  const cards = await HomepageCard.find({ isActive: true })
    .sort({ order: 1 })
    .populate('mainCategory', 'name')
    .populate('subcategoryItems.category', 'name');

  return cards.map((card) => {
    const cardObj = card.toObject();
    if (cardObj.mainImage) {
      cardObj.optimizedMainImage = getOptimizedImagePaths(`/uploads/homepage-cards/${cardObj.mainImage}`);
    }
    if (cardObj.subcategoryItems && cardObj.subcategoryItems.length > 0) {
      cardObj.optimizedSubcategoryItems = cardObj.subcategoryItems.map((item) => ({
        ...item,
        optimizedImage: getOptimizedImagePaths(`/uploads/homepage-cards/${item.image}`)
      }));
    }
    return cardObj;
  });
};

module.exports = { loadHomepageCards };
