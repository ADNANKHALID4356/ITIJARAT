const Order = require('../models/Order');
const Product = require('../models/Product');
const { getBestSellers } = require('./bestSellers');
const { CARD_FIELDS, PUBLIC_PRODUCT, withCardImage } = require('./productCards');

const HISTORY_DAYS = 180;
const PAGE_ROW = 8; // products to fill the product page row
const MIN_SHARED_ORDERS = 2; // one order is a coincidence, not "often bought together"
const CONFIRMED = ['processing', 'shipped', 'delivered'];
const MATCH_FIELDS = 'vendor category mainCategory subCategory tags brand';
const BUYABLE = { ...PUBLIC_PRODUCT, stock: { $gt: 0 } };

const idSet = (...lists) => new Set(lists.flat().filter(Boolean).map(String));
const overlap = (a, b) => { for (const x of a) if (b.has(x)) return true; return false; };

const interleave = (...lists) => {
  const out = [];
  for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++) out.push(...lists.map((l) => l[i]));
  return out.filter(Boolean);
};
/** First `limit` products, each once, none of them in `exclude`. */
const pickUnique = (products, exclude, limit) => {
  const seen = idSet(exclude);
  return products.filter((p) => !seen.has(String(p._id)) && seen.add(String(p._id))).slice(0, limit);
};

/** Remove fields that are only used for matching. */
const toCard = ({ category, mainCategory, subCategory, tags, brand, ...card }) => withCardImage(card);

/** Ids of products bought in the same confirmed orders, most frequent first. */
const boughtTogetherIds = async (ids, limit) => {
  const rows = await Order.aggregate([
    {
      $match: {
        'cart.productId': { $in: ids },
        status: { $in: CONFIRMED },
        parentOrderId: { $exists: false }, // split orders also exist as sub-orders
        createdAt: { $gte: new Date(Date.now() - HISTORY_DAYS * 864e5) }
      }
    },
    { $project: { items: { $setUnion: ['$cart.productId', []] } } },
    { $unwind: '$items' },
    { $match: { items: { $nin: ids } } },
    { $group: { _id: '$items', orders: { $sum: 1 } } },
    { $match: { orders: { $gte: MIN_SHARED_ORDERS } } },
    { $sort: { orders: -1, _id: 1 } },
    { $limit: limit }
  ]);
  return rows.map((r) => r._id);
};

const loadInOrder = async (ids, extra = {}) => {
  if (!ids.length) return [];
  const docs = await Product.find({ ...BUYABLE, ...extra, _id: { $in: ids } }).select(`${CARD_FIELDS} ${MATCH_FIELDS}`).lean();
  const byId = new Map(docs.map((d) => [String(d._id), d]));
  return ids.map((id) => byId.get(String(id))).filter(Boolean);
};

/** Products from the same categories, closest match first. */
const similarTo = async (sources, extra = {}) => {
  const categories = sources.flatMap((s) => [s.category, s.mainCategory]).flat().filter(Boolean);
  const candidates = await Product.find({
    $and: [BUYABLE, { $or: [{ category: { $in: categories } }, { mainCategory: { $in: categories } }] }],
    ...extra,
    _id: { $nin: sources.map((s) => s._id) }
  }).select(`${CARD_FIELDS} ${MATCH_FIELDS}`).sort({ createdAt: -1 }).limit(200).lean();

  const subs = idSet(sources.map((s) => s.subCategory).flat());
  const tags = idSet(sources.map((s) => s.tags).flat());
  const brands = idSet(sources.map((s) => s.brand));
  const price = sources.reduce((sum, s) => sum + s.price, 0) / sources.length;

  const score = (p) =>
    (overlap(idSet(p.subCategory), subs) ? 3 : 0)
    + (overlap(idSet(p.tags), tags) ? 1 : 0)
    + (brands.has(String(p.brand)) ? 1 : 0)
    + Math.min(p.price, price) / Math.max(p.price, price, 1) // similar price: up to 1
    + ((p.rating || 0) / 5) * Math.min((p.reviewCount || 0) / 5, 1); // well reviewed: up to 1

  return candidates.map((p) => [score(p), p]).sort((a, b) => b[0] - a[0]).map(([, p]) => p);
};

const loadSources = (ids) => Product.find({ _id: { $in: ids } }).select(`price ${MATCH_FIELDS}`).lean();

/** Best-selling and well-reviewed products in turn. */
const loadPopular = async (limit, extra = {}) => {
  const filter = { ...BUYABLE, ...extra };
  const select = `${CARD_FIELDS} ${MATCH_FIELDS}`;
  const [popular, reviewed] = await Promise.all([
    getBestSellers({ limit: 12, select, filter }),
    Product.find(filter).select(select).sort({ rating: -1, reviewCount: -1, createdAt: -1 }).limit(limit).lean()
  ]);
  return interleave(popular, reviewed);
};

/** For a product page. Empty lists are normal: the page hides those sections. */
const forProduct = async (id) => {
  const sources = await loadSources([id]);
  if (!sources.length) return null;
  const self = sources[0]._id;
  const [together, similar, popular] = await Promise.all([
    boughtTogetherIds([self], 4).then((ids) => loadInOrder(ids)),
    similarTo(sources),
    loadPopular(PAGE_ROW)
  ]);
  const used = [self, ...together.map((p) => p._id)];
  // Small categories are topped up with popular products so the row stays useful.
  const close = pickUnique(similar, used, 12);
  const extra = pickUnique(popular, [...used, ...close.map((p) => p._id)], Math.max(0, PAGE_ROW - close.length));
  return { boughtTogether: together.map(toCard), similar: [...close, ...extra].map(toCard) };
};

/**
 * One-tap add-ons for a cart: bought together first, then same-category,
 * best-selling and well-reviewed products in turn. Items no dearer than the
 * dearest cart item come first. Nothing that needs a size, since these are
 * added without leaving the page.
 */
const forCart = async (ids, limit) => {
  const sources = await loadSources(ids);
  if (!sources.length) return [];
  const sourceIds = sources.map((s) => s._id);
  const extra = { hasSizes: { $ne: true } };
  const dearest = Math.max(...sources.map((s) => s.price));
  const [together, similar, popular] = await Promise.all([
    boughtTogetherIds(sourceIds, limit).then((found) => loadInOrder(found, extra)),
    similarTo(sources, extra),
    loadPopular(limit * 4, extra)
  ]);
  const rest = interleave(similar, popular);
  const affordable = (p) => p.price <= dearest;
  const mixed = [...together, ...rest.filter(affordable), ...rest.filter((p) => !affordable(p))];

  const picked = pickUnique(mixed, sourceIds, limit);
  await Product.populate(picked, { path: 'vendor', select: 'businessName' }); // checkout groups items by seller
  return picked.map(toCard);
};

module.exports = { forProduct, forCart };
