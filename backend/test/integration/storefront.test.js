// End to end through the real API: the storefront version that makes admin
// changes show at once, the one-request homepage bundle, and hero cards that
// link to a category or subcategory.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { startServer, request } = require('../helpers/server');

const User = require('../../models/User');
const Category = require('../../models/Category');
const Product = require('../../models/Product');

const ADMIN = { email: 'store-admin@example.org', password: 'Admin#Pass-2026' };
let server; let call; let adminToken; let jewellery; let rings; let watches; let product;

const version = async () => {
  const res = await call('GET', '/storefront/version');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') || '', /no-store/);
  return res.body.v;
};

const homeData = async (v) => {
  const res = await call('GET', `/homepage/all-data${v ? `?v=${v}` : ''}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res;
};

const heroForm = (fields, image) => {
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => form.append(k, v));
  if (image) form.append('image', new Blob([image], { type: 'image/png' }), 'card.png');
  return form;
};

let png;

before(async () => {
  server = await startServer();
  call = request(server.api);
  png = await sharp({ create: { width: 30, height: 40, channels: 3, background: '#5B1830' } }).png().toBuffer();
  await User.create({ name: 'Store Admin', email: ADMIN.email, password: ADMIN.password, role: 'admin', isActive: true });
  jewellery = await Category.create({ name: 'Jewellery', createdByType: 'admin' });
  watches = await Category.create({ name: 'Watches', createdByType: 'admin' });
  rings = await Category.create({ name: 'Rings', parentCategory: jewellery._id, createdByType: 'admin' });
  product = await Product.create({ title: 'Store Lamp', description: 'A lamp', price: 900, stock: 5, category: [jewellery._id], isActive: true });
  const login = await call('POST', '/admin/login', { body: ADMIN });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  adminToken = login.body.token;
});

after(async () => { await server?.stop(); });

test('the version endpoint is never cached and has a version from start-up', async () => {
  assert.ok((await version()) > 0);
});

test('only the current version may be kept long by Cloudflare and browsers', async () => {
  const v = await version();
  const current = await homeData(v);
  assert.match(current.headers.get('cache-control'), /max-age=86400/);
  for (const other of [undefined, 12345]) {
    const res = await homeData(other);
    assert.match(res.headers.get('cache-control'), /max-age=30/);
  }
});

test('the homepage bundle includes the category cards', async () => {
  const res = await homeData(await version());
  assert.ok(Array.isArray(res.body.homepageCards));
  assert.ok(Array.isArray(res.body.heroCards));
});

test('admin product, category and hero card changes move the version on', async () => {
  let v = await version();
  const form = new FormData();
  form.append('title', 'Store Lamp Renamed');
  assert.equal((await call('PUT', `/admin/products/${product._id}`, { token: adminToken, form })).status, 200);
  const afterProduct = await version();
  assert.ok(afterProduct > v, 'product edit');
  v = afterProduct;

  const cat = await call('PUT', `/admin/categories/${watches._id}`, { token: adminToken, body: { name: 'Watches', description: 'Time' } });
  assert.equal(cat.status, 200, JSON.stringify(cat.body));
  const afterCategory = await version();
  assert.ok(afterCategory > v, 'category edit');

  const res = await homeData(afterCategory);
  assert.equal(res.headers.get('cache-control').includes('86400'), true);
});

test('hero cards: a subcategory must belong to the chosen category', async () => {
  const cases = [
    [{ heading: 'Bad', category: String(rings._id) }, 'a subcategory as the main category'],
    [{ heading: 'Bad', category: String(watches._id), subCategory: String(rings._id) }, 'a subcategory of another category'],
    [{ heading: 'Bad', category: '', subCategory: String(rings._id) }, 'a subcategory without a category'],
    [{ heading: 'Bad', category: 'nope' }, 'an invalid id'],
  ];
  for (const [fields, what] of cases) {
    const res = await call('POST', '/homepage/hero-cards', { token: adminToken, form: heroForm(fields, png) });
    assert.equal(res.status, 400, `accepted ${what}: ${JSON.stringify(res.body)}`);
  }
});

test('hero cards link to their category and follow renames', async () => {
  const created = await call('POST', '/homepage/hero-cards', {
    token: adminToken,
    form: heroForm({ heading: 'Rings', category: String(jewellery._id), subCategory: String(rings._id), link: '/ignored' }, png),
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.card.link, '/category-group/rings');

  const shownLink = async () => (await homeData(await version())).body.heroCards.find((c) => c.heading === 'Rings')?.link;
  assert.equal(await shownLink(), '/category-group/rings');

  const rename = await call('PUT', `/admin/categories/${rings._id}`, { token: adminToken, body: { name: 'Gold Rings' } });
  assert.equal(rename.status, 200, JSON.stringify(rename.body));
  assert.equal(await shownLink(), '/category-group/gold-rings');

  // Clearing the category brings back a custom link
  const edited = await call('PUT', `/homepage/hero-cards/${created.body.card._id}`, {
    token: adminToken, form: heroForm({ category: '', subCategory: '', link: '/products' }),
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal(edited.body.card.category, undefined);
  assert.equal(await shownLink(), '/products');
});

test('clearing the homepage cache needs an admin', async () => {
  assert.equal((await call('POST', '/homepage/clear-cache')).status, 401);
  assert.equal((await call('POST', '/homepage/clear-cache', { token: adminToken })).status, 200);
});
