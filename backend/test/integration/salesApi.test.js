// End to end through the real API: the sales count customers see, the admin-only
// endpoint for sales made outside the website, and the fields vendors may not set.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { startServer, request } = require('../helpers/server');
const { JWT_SECRET } = require('../../config/jwt');

const User = require('../../models/User');
const Category = require('../../models/Category');
const Product = require('../../models/Product');
const { recalculateAll } = require('../../services/salesCounter');

const ADMIN = { email: 'sales-admin@example.org', password: 'Admin#Pass-2026' };
let server; let call; let adminToken; let vendorToken; let vendor; let product; let vendorProduct;

const order = (n, status, items) => ({
  orderNumber: `SALES-${n}`, status, parentOrderId: null, totalAmount: 1,
  cart: items.map(([productId, quantity, itemStatus = status]) => ({ productId, quantity, status: itemStatus, title: 'x', price: 1 })),
});

before(async () => {
  server = await startServer();
  call = request(server.api);
  await User.create({ name: 'Sales Admin', email: ADMIN.email, password: ADMIN.password, role: 'admin', isActive: true });
  vendor = await User.create({ name: 'Sales Vendor', email: 'sales-vendor@example.org', password: 'Vendor#Pass-2026', role: 'vendor', isActive: true });
  vendorToken = jwt.sign({ vendorId: vendor._id, userType: 'vendor' }, JWT_SECRET, { expiresIn: '1h' });
  const category = await Category.create({ name: 'Sales Category' });
  [product, vendorProduct] = await Product.create([
    { title: 'Counted Lamp', description: 'A lamp', price: 900, stock: 50, category: [category._id], isActive: true },
    { title: 'Vendor Mug', description: 'A mug', price: 400, stock: 50, category: [category._id], isActive: true, vendor: vendor._id },
  ]);
  const login = await call('POST', '/admin/login', { body: ADMIN });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  adminToken = login.body.token;
});

after(async () => { await server?.stop(); });

const shown = async () => {
  const res = await call('GET', `/products/${product._id}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const p = res.body.product || res.body.data || res.body;
  return p.salesCount ?? 0;
};

test('delivered orders raise the count; cancelled and undelivered ones do not', async () => {
  await server.db.collection('orders').insertMany([
    order(1, 'delivered', [[product._id, 4]]),
    order(2, 'cancelled', [[product._id, 7]]),
    order(3, 'shipped', [[product._id, 9]]),
  ]);
  await recalculateAll();
  assert.equal(await shown(), 4);
});

test('the sales endpoint is for admins only', async () => {
  const body = { manualSalesCount: 10 };
  assert.equal((await call('PATCH', `/admin/products/${product._id}/sales`, { body })).status, 401);
  assert.equal((await call('PATCH', `/admin/products/${product._id}/sales`, { body, token: vendorToken })).status, 403);
});

test('the admin endpoint validates its input', async () => {
  for (const manualSalesCount of [-1, 1.5, 1000001, '12', null]) {
    const res = await call('PATCH', `/admin/products/${product._id}/sales`, { token: adminToken, body: { manualSalesCount } });
    assert.equal(res.status, 400, `accepted ${JSON.stringify(manualSalesCount)}`);
  }
  const long = await call('PATCH', `/admin/products/${product._id}/sales`, { token: adminToken, body: { manualSalesCount: 1, reason: 'x'.repeat(201) } });
  assert.equal(long.status, 400);
  assert.equal((await call('PATCH', '/admin/products/000000000000000000000000/sales', { token: adminToken, body: { manualSalesCount: 1 } })).status, 404);
  assert.equal((await call('PATCH', '/admin/products/not-an-id/sales', { token: adminToken, body: { manualSalesCount: 1 } })).status, 400);
});

test('units sold elsewhere are added to delivered units and kept by recounts', async () => {
  const res = await call('PATCH', `/admin/products/${product._id}/sales`, { token: adminToken, body: { manualSalesCount: 120, reason: 'shop sales' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.salesCount, 124);
  assert.equal(res.body.data.manualSalesLog[0].reason, 'shop sales');
  assert.equal(await shown(), 124);
  await recalculateAll();
  assert.equal(await shown(), 124);

  const list = await call('GET', '/products?limit=50');
  assert.equal(list.status, 200);
  const items = list.body.products || list.body.data || [];
  assert.equal(items.find((p) => String(p._id) === String(product._id))?.salesCount, 124);
});

test('the product form cannot set sales or ratings', async () => {
  const form = new FormData();
  form.append('title', 'Counted Lamp');
  form.append('salesCount', '99999');
  form.append('manualSalesCount', '99999');
  form.append('rating', '5');
  await call('PUT', `/admin/products/${product._id}`, { token: adminToken, form });
  const saved = await Product.findById(product._id).lean();
  assert.equal(saved.salesCount, 124);
  assert.equal(saved.manualSalesCount, 120);
  assert.notEqual(saved.rating, 5);
});

test('a vendor cannot set ratings, sales, approval or owner on their product', async () => {
  const form = new FormData();
  form.append('title', 'Vendor Mug Renamed');
  form.append('rating', '5');
  form.append('reviewCount', '500');
  form.append('salesCount', '99999');
  form.append('manualSalesCount', '99999');
  form.append('vendor', String(product._id));
  const res = await call('PUT', `/vendors/products/${vendorProduct._id}`, { token: vendorToken, form });
  assert.ok(res.status < 500, `vendor update failed: ${res.status} ${JSON.stringify(res.body)}`);
  const saved = await Product.findById(vendorProduct._id).lean();
  assert.notEqual(saved.rating, 5);
  assert.notEqual(saved.reviewCount, 500);
  assert.equal(saved.salesCount ?? 0, 0);
  assert.equal(saved.manualSalesCount ?? 0, 0);
  assert.equal(String(saved.vendor), String(vendor._id));
});
