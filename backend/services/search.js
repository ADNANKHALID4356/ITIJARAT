/**
 * Site-wide search: products, categories, wholesale suppliers, used items and
 * property, ranked together. Used by the header suggestions and the search page.
 *
 * Matching is accent-insensitive ("decor" finds "Décor"), ignores simple plurals
 * ("watches" finds "watch") and needs every word of the query to match somewhere.
 * Typed text is always escaped before it becomes a database pattern.
 */
const Product = require('../models/Product');
const Category = require('../models/Category');
const UsedProduct = require('../models/UsedProduct');
const Property = require('../models/Property');
const WholesaleSupplier = require('../models/WholesaleSupplier');
const { PUBLIC_PRODUCT, withCardImage } = require('./productCards');

const TYPES = ['product', 'category', 'wholesale', 'used', 'property'];
const MAX_QUERY = 80;
const MAX_WORDS = 6;
const CANDIDATES = 60; // per type, before ranking

const ACCENTS = { a: '[aàáâãäå]', c: '[cç]', e: '[eèéêë]', i: '[iìíîï]', n: '[nñ]', o: '[oòóôõö]', u: '[uùúûü]', y: '[yýÿ]' };

/** Lower case, accents removed, "&" read as "and", punctuation as spaces. */
const normalize = (text = '') => String(text)
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

/** "watches" -> "watch", "plates" -> "plate", "glass" stays. */
const stem = (word) => {
  if (word.length > 4 && /(ches|shes|sses|xes|zes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
};

/** Words customers use for the same thing (British and American spelling, trade names). */
const ALIASES = [
  ['perfume', 'parfum', 'fragrance', 'scent', 'attar'],
  ['jewellery', 'jewelry'],
  ['mobile', 'phone', 'smartphone'],
  ['colour', 'color'],
  ['grey', 'gray'],
  ['sofa', 'couch'],
  ['flat', 'apartment']
];
const variants = (word) => {
  const w = stem(word);
  const group = ALIASES.find((g) => g.some((a) => stem(a) === w));
  return group ? [...new Set([w, ...group.map(stem)])] : [w];
};

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Pattern for one word (and its aliases) that also matches accented letters in stored text. */
const wordPattern = (word) => new RegExp(
  variants(word).map((v) => [...escape(v)].map((ch) => ACCENTS[ch] || ch).join('')).join('|'), 'i'
);

const parseQuery = (raw) => {
  const text = normalize(String(raw || '').slice(0, MAX_QUERY));
  const words = [...new Set(text.split(' ').filter(Boolean))].filter((w) => w !== 'and').slice(0, MAX_WORDS);
  return { text, words };
};

/** Every word must match at least one of the fields. */
const allWords = (words, fields) => ({
  $and: words.map((w) => ({ $or: fields.map((f) => ({ [f]: wordPattern(w) })) }))
});

/**
 * Relevance of one result. The title counts most: exact title, then a title
 * starting with the query, then each word as a whole title word, a word start
 * or a part. Then labels (category, brand, tags, city) and last the description.
 */
const score = ({ text, words }, title, labels = '', description = '') => {
  const t = normalize(title);
  const tw = t.split(' ');
  const lab = normalize(labels);
  const desc = normalize(description);
  let s = 0;
  if (t === text) s += 100;
  else if (t.startsWith(text)) s += 70;
  else if (t.includes(text)) s += 45;
  words.forEach((word) => {
    const vs = variants(word);
    if (tw.some((x) => vs.includes(x) || vs.includes(stem(x)))) s += 18;
    else if (tw.some((x) => vs.some((v) => x.startsWith(v)))) s += 12;
    else if (vs.some((v) => t.includes(v))) s += 6;
    else if (vs.some((v) => lab.includes(v))) s += 8;
    else if (vs.some((v) => desc.includes(v))) s += 2;
  });
  return s;
};

const uploadPath = (folder, file) => {
  if (!file) return null;
  if (/^(https?:|\/uploads\/)/.test(file)) return file;
  return `/uploads/${folder}/${String(file).replace(/^\/?(uploads\/)?([\w-]+\/)?/, '')}`;
};

const plainText = (s = '', max = 90) => {
  const t = String(s).replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')}…` : t;
};

const categoryUrl = (name) => `/category-group/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;

// ---- one finder per type: returns [{ score, result }] ----

const findCategories = async (q) => {
  const docs = await Category.find({ isActive: { $ne: false }, ...allWords(q.words, ['name', 'description']) })
    .select('name description parentCategory').limit(CANDIDATES).lean();
  return docs.map((c) => ({
    score: score(q, c.name, '', c.description) + 8, // a category is a strong answer to a short query
    result: { type: 'category', id: String(c._id), title: c.name, subtitle: 'See every product in this category', url: categoryUrl(c.name) }
  }));
};

const findProducts = async (q, categoryIds) => {
  const textFields = ['title', 'brand', 'tags', 'keywords', 'seoKeywords', 'description'];
  // A word can also match through the product's category name ("jewellery" finds every piece in it)
  const byWord = q.words.map((w) => {
    const ids = categoryIds.get(stem(w)) || [];
    const or = textFields.map((f) => ({ [f]: wordPattern(w) }));
    if (ids.length) or.push({ category: { $in: ids } }, { mainCategory: { $in: ids } }, { subCategory: { $in: ids } });
    return { $or: or };
  });
  const docs = await Product.find({ $and: [PUBLIC_PRODUCT, ...byWord] })
    .select('title slug price originalPrice image images brand tags description stock hasSizes rating reviewCount salesCount wholesaleAvailable category')
    .populate('category', 'name')
    .limit(CANDIDATES * 2).lean();
  return docs.map((p) => {
    const categories = (p.category || []).map((c) => c?.name).filter(Boolean);
    const popularity = Math.min(6, (p.salesCount || 0) / 5) + ((p.rating || 0) * Math.min(p.reviewCount || 0, 5)) / 10;
    const card = withCardImage({ image: p.image || p.images?.[0] });
    return {
      score: score(q, p.title, [p.brand, ...(p.tags || []), ...categories].join(' '), p.description) + popularity - (p.stock > 0 ? 0 : 10),
      result: {
        type: 'product', id: String(p._id), title: p.title, url: `/product/${p.slug || p._id}`,
        subtitle: [categories[0], p.wholesaleAvailable && 'Wholesale available'].filter(Boolean).join(' · '),
        image: card.image, optimizedImage: card.optimizedImage,
        price: p.price, originalPrice: p.originalPrice > p.price ? p.originalPrice : undefined,
        rating: p.rating, reviewCount: p.reviewCount, salesCount: p.salesCount, inStock: p.stock > 0, wholesale: Boolean(p.wholesaleAvailable),
        // the fields the shared product card and add-to-cart need
        _id: String(p._id), slug: p.slug, stock: p.stock, hasSizes: Boolean(p.hasSizes)
      }
    };
  });
};

const findWholesale = async (q) => {
  const docs = await WholesaleSupplier.find({ isActive: true, ...allWords(q.words, ['supplierName', 'categoryName', 'specialties', 'description', 'categoryDescription']) })
    .select('supplierName categoryName specialties description profileImage productImages').limit(CANDIDATES).lean();
  return docs.map((w) => ({
    score: score(q, w.supplierName, [w.categoryName, ...(w.specialties || [])].join(' '), w.description),
    result: {
      type: 'wholesale', id: String(w._id), title: w.supplierName, url: `/wholesale/${w._id}`,
      subtitle: ['Wholesale supplier', w.categoryName].filter(Boolean).join(' · '),
      image: uploadPath('wholesale-suppliers', w.profileImage || w.productImages?.[0]?.filename)
    }
  }));
};

const findUsed = async (q) => {
  const docs = await UsedProduct.find({ status: 'approved', ...allWords(q.words, ['title', 'brand', 'model', 'category', 'description', 'location']) })
    .select('title brand model category description location price condition images').limit(CANDIDATES).lean();
  return docs.map((u) => ({
    score: score(q, u.title, [u.brand, u.model, u.category, u.location].join(' '), u.description),
    result: {
      type: 'used', id: String(u._id), title: u.title, url: `/used-products/${u._id}`,
      subtitle: ['Used', u.condition, u.location].filter(Boolean).join(' · '),
      image: uploadPath('used-products', u.images?.[0]), price: u.price
    }
  }));
};

const findProperty = async (q) => {
  const docs = await Property.find({ status: 'approved', ...allWords(q.words, ['title', 'propertyType', 'city', 'area_name', 'address', 'description', 'listingType']) })
    .select('title propertyType city area_name listingType price images description').limit(CANDIDATES).lean();
  return docs.map((p) => ({
    score: score(q, p.title, [p.propertyType, p.city, p.area_name, p.listingType].join(' '), p.description),
    result: {
      type: 'property', id: String(p._id), title: p.title, url: `/properties/${p._id}`,
      subtitle: [`Property for ${(p.listingType || 'sale').toLowerCase()}`, [p.area_name, p.city].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
      image: uploadPath('properties', p.images?.[0]), price: p.price
    }
  }));
};

/**
 * @param {string} raw     what the customer typed
 * @param {object} options type: one of TYPES or 'all'; limit: results to return
 * @returns {{ query, counts, results }} results best first; counts per type
 */
const search = async (raw, { type = 'all', limit = 10 } = {}) => {
  const q = parseQuery(raw);
  const counts = Object.fromEntries(TYPES.map((t) => [t, 0]));
  if (!q.words.length) return { query: q.text, counts, results: [] };

  // Categories whose name holds a query word, so products inside them are found too
  const matchingCategories = await Category.find({ $or: q.words.map((w) => ({ name: wordPattern(w) })) }).select('_id name').lean();
  const categoryIds = new Map(q.words.map((w) => [stem(w), matchingCategories.filter((c) => wordPattern(w).test(c.name)).map((c) => c._id)]));

  const found = await Promise.all([
    findProducts(q, categoryIds), findCategories(q), findWholesale(q), findUsed(q), findProperty(q)
  ]);
  const all = found.flat();
  all.forEach(({ result }) => { counts[result.type] += 1; });

  const ranked = all
    .filter(({ result }) => type === 'all' || result.type === type)
    .sort((a, b) => b.score - a.score || a.result.title.localeCompare(b.result.title))
    .slice(0, limit)
    .map(({ result }) => result);
  return { query: q.text, counts, results: ranked };
};

module.exports = { search, TYPES, normalize, stem, escapeRegex: escape };
