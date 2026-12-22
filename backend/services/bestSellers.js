const Order = require('../models/Order');
const Product = require('../models/Product');
const BestSellerPicks = require('../models/BestSellerPicks');

const WINDOW_DAYS = 90;
const CONFIRMED = ['processing', 'shipped', 'delivered'];
const CANCELLED = ['cancelled', 'cancelled_by_customer', 'cancelled_by_user'];

/**
 * Units sold per product, best first. "placed" orders are not counted: anyone
 * can place an order, so counting them would let a row be gamed. Split orders
 * are stored as a parent plus sub-orders, so only parents are counted.
 */
const getSalesRanking = (limit) =>
  Order.aggregate([
    {
      $match: {
        status: { $in: CONFIRMED },
        parentOrderId: { $exists: false },
        createdAt: { $gte: new Date(Date.now() - WINDOW_DAYS * 864e5) }
      }
    },
    { $unwind: '$cart' },
    { $match: { 'cart.status': { $nin: CANCELLED } } },
    { $group: { _id: '$cart.productId', units: { $sum: '$cart.quantity' } } },
    { $sort: { units: -1, _id: 1 } },
    { $limit: limit }
  ]);

/**
 * Real sellers first (by units sold), then the admin's picks. Picks always get
 * a place, so sales can use at most (limit - picks) places.
 * `salesRank` is only set on products with real sales.
 */
const getBestSellers = async ({ limit, select, filter }) => {
  const [ranking, picks] = await Promise.all([
    getSalesRanking(limit * 2),
    BestSellerPicks.findOne().select('products').lean()
  ]);
  const pickIds = (picks?.products || []).map(String);
  const soldIds = ranking.map((r) => String(r._id));

  const docs = await Product.find({ ...filter, _id: { $in: [...new Set([...soldIds, ...pickIds])] } })
    .select(select)
    .lean();
  const byId = new Map(docs.map((d) => [String(d._id), d]));

  const sold = soldIds.filter((id) => byId.has(id));
  const extraPicks = pickIds.filter((id) => byId.has(id) && !sold.includes(id)).slice(0, limit);
  return [
    ...sold.slice(0, limit - extraPicks.length).map((id, i) => ({ ...byId.get(id), salesRank: i + 1 })),
    ...extraPicks.map((id) => byId.get(id))
  ];
};

module.exports = { getBestSellers };
