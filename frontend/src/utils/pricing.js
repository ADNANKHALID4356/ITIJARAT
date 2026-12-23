/** Shipping rules shown to customers. The server applies the same ones in orderController.createOrder. */
export const FREE_SHIPPING_FROM = 10000;

export const formatPKR = (n) => `PKR ${Math.round(Number(n) || 0).toLocaleString()}`;

const itemPrice = (item) => Number(item.productData?.price ?? item.price) || 0;
export const lineTotal = (item) => itemPrice(item) * (item.quantity || 1);

/** One order pays the highest single shipping fee, and nothing from FREE_SHIPPING_FROM up. */
export const getTotals = (items) => {
  const subtotal = items.reduce((sum, item) => sum + lineTotal(item), 0);
  const highestFee = Math.max(0, ...items.map((item) => Number(item.productData?.shipping ?? item.shipping) || 0));
  const shipping = subtotal >= FREE_SHIPPING_FROM ? 0 : highestFee;
  return { subtotal, shipping, total: subtotal + shipping };
};

/** Whole-number percent saved against the crossed-out price; 0 when there is no real saving. */
export const discountPercent = (price, originalPrice) => {
  const now = Number(price) || 0;
  const was = Number(originalPrice) || 0;
  if (was <= 0 || now >= was) return 0;
  return Math.round(((was - now) / was) * 100);
};
