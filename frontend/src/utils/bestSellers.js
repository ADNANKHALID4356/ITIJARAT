/** `salesRank` is set only on products with real sales; the rest were picked by an admin. */
export const bestSellerBadge = (product) => (product.salesRank ? `#${product.salesRank} Best seller` : 'Popular choice');

export const bestSellerSubtitle = (products) =>
  (products.some((p) => p.salesRank) ? 'What customers are buying most' : 'Popular choices from across the shop');
