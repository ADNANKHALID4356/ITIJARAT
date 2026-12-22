/** Pure price arithmetic for discount campaigns (no database access). */

/** The sale price for a base price; whole rupees, never below 1. */
const salePrice = (basePrice, type, value) => {
  const base = Number(basePrice) || 0;
  const off = type === 'percent' ? base * (Number(value) / 100) : Number(value);
  return Math.max(1, Math.round(base - off));
};

/** Price fields to store while a campaign applies to a product. */
const promotedFields = (base, promo) => {
  const price = salePrice(base.price, promo.type, promo.value);
  const shownOriginal = Math.max(Number(base.originalPrice) || 0, base.price);
  return {
    price,
    originalPrice: shownOriginal,
    discount: Math.round((1 - price / shownOriginal) * 100),
  };
};

module.exports = { salePrice, promotedFields };
