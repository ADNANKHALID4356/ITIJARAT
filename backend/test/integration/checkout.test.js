// End to end through the real API: settings, guest cash-on-delivery order, private order access,
// returns, product alerts, error reports and admin sign-in.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, request } = require('../helpers/server');

const User = require('../../models/User');
const Category = require('../../models/Category');
const Product = require('../../models/Product');

const ADMIN = { email: 'admin@example.org', password: 'Admin#Pass-2026' };
let server; let call; let adminToken; let products;

const orderForm = ({ method = 'cash_on_delivery', country = 'Pakistan', qty = 1, email = 'guest@example.org' } = {}) => {
  const form = new FormData();
  form.append('orderData', JSON.stringify({
    items: [{ productId: String(products[0]._id), quantity: qty }, { productId: String(products[1]._id), quantity: 1 }],
    customerInfo: { name: 'Test Guest', email, phone: '03001234567' },
    shippingInfo: { street: '1 Test Road', city: 'Lahore', state: 'Punjab', country },
    paymentInfo: { method },
  }));
  return form;
};

before(async () => {
  server = await startServer();
  call = request(server.api);
  await User.create({ name: 'Test Admin', email: ADMIN.email, password: ADMIN.password, role: 'admin', isActive: true });
  const category = await Category.create({ name: 'Test Category' });
  products = await Product.create([
    { title: 'Test Watch', description: 'A watch', price: 5000, stock: 10, category: [category._id] },
    { title: 'Test Plate', description: 'A plate', price: 1200, stock: 10, category: [category._id] },
  ]);
  const login = await call('POST', '/admin/login', { body: ADMIN });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  adminToken = login.body.token;
});

after(async () => { await server?.stop(); });

test('health check answers', async () => {
  assert.equal((await call('GET', '/health')).status, 200);
});

test('admin sign-in failure gives one generic message', async () => {
  const wrong = await call('POST', '/admin/login', { body: { email: ADMIN.email, password: 'nope' } });
  const unknown = await call('POST', '/admin/login', { body: { email: 'nobody@example.org', password: 'nope' } });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.message, unknown.body.message);
});

test('cash on delivery is off until an admin turns it on', async () => {
  const refused = await call('POST', '/orders/with-receipt', { form: orderForm() });
  assert.equal(refused.status, 400);
  assert.equal(refused.body.code, 'COD_UNAVAILABLE');
  assert.equal((await call('PUT', '/admin/settings/checkout', { body: { cashOnDelivery: { enabled: true } } })).status, 401);
  const on = await call('PUT', '/admin/settings/checkout', { token: adminToken, body: { cashOnDelivery: { enabled: true, maxOrderTotal: 50000 } } });
  assert.equal(on.status, 200, JSON.stringify(on.body));
  const pub = await call('GET', '/settings/public');
  assert.deepEqual(pub.body.data.checkout, { advancePayment: { enabled: true }, cashOnDelivery: { enabled: true, maxOrderTotal: 50000 } });
});

let order; let accessKey;

test('a guest places a cash-on-delivery order and stock is reserved', async () => {
  const placed = await call('POST', '/orders/with-receipt', { form: orderForm({ qty: 2 }) });
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  order = placed.body.order;
  accessKey = placed.body.accessKey;
  assert.ok(order.orderNumber && accessKey);
  const watch = await Product.findById(products[0]._id).lean();
  assert.equal(watch.stock, 8);
});

test('cash on delivery is refused outside Pakistan, and advance payment needs a receipt', async () => {
  const abroad = await call('POST', '/orders/with-receipt', { form: orderForm({ country: 'United Kingdom' }) });
  assert.equal(abroad.status, 400);
  assert.match(abroad.body.message, /Pakistan/);
  const noReceipt = await call('POST', '/orders/with-receipt', { form: orderForm({ method: 'advance_payment' }) });
  assert.equal(noReceipt.status, 400);
});

test('the admin can switch advance payment off; it is then refused', async () => {
  const off = await call('PUT', '/admin/settings/checkout', { token: adminToken, body: { advancePayment: { enabled: false }, cashOnDelivery: { enabled: true, maxOrderTotal: 50000 } } });
  assert.equal(off.status, 200, JSON.stringify(off.body));
  assert.equal((await call('GET', '/settings/public')).body.data.checkout.advancePayment.enabled, false);
  const refused = await call('POST', '/orders/with-receipt', { form: orderForm({ method: 'advance_payment' }) });
  assert.equal(refused.status, 400);
  assert.equal(refused.body.code, 'PAYMENT_METHOD_UNAVAILABLE');
  const bothOff = await call('PUT', '/admin/settings/checkout', { token: adminToken, body: { advancePayment: { enabled: false }, cashOnDelivery: { enabled: false } } });
  assert.equal(bothOff.status, 400, 'at least one method stays on');
  const on = await call('PUT', '/admin/settings/checkout', { token: adminToken, body: { advancePayment: { enabled: true }, cashOnDelivery: { enabled: true, maxOrderTotal: 50000 } } });
  assert.equal(on.status, 200);
});

test('an order is private: proof of ownership is required', async () => {
  const path = `/orders/confirmation/${order.orderNumber}`;
  const none = await call('GET', path);
  assert.equal(none.status, 403);
  assert.equal(none.body.verify, true);
  const wrongEmail = await call('GET', path, { headers: { 'X-Order-Email': 'someone@example.net' } });
  assert.equal(wrongEmail.status, 404);
  const byKey = await call('GET', path, { headers: { 'X-Order-Key': accessKey } });
  assert.equal(byKey.status, 200);
  const byEmail = await call('GET', path, { headers: { 'X-Order-Email': 'GUEST@example.org' } });
  assert.equal(byEmail.status, 200);
  assert.ok(!JSON.stringify(byKey.body).includes('accessKeyHash'), 'key hash never leaves the server');
});

test('returns: only after delivery, once, and admin decisions follow the allowed order', async () => {
  const path = `/orders/${order.orderNumber}/return`;
  const headers = { 'X-Order-Key': accessKey };
  const early = await call('POST', path, { headers, body: { reason: 'damaged' } });
  assert.equal(early.status, 409);

  await server.db.collection('orders').updateOne({ orderNumber: order.orderNumber }, { $set: { status: 'delivered', deliveredAt: new Date() } });
  const status = await call('GET', path, { headers });
  assert.equal(status.body.data.canRequest, true);
  assert.equal((await call('POST', path, { body: { reason: 'damaged' } })).status, 403, 'needs proof of ownership');

  const asked = await call('POST', path, { headers, body: { reason: 'damaged', items: [{ productId: String(products[0]._id), quantity: 1 }] } });
  assert.equal(asked.status, 201, JSON.stringify(asked.body));
  assert.equal(asked.body.data.request.estimatedRefund, 5000);
  assert.equal((await call('POST', path, { headers, body: { reason: 'damaged' } })).status, 409, 'only one request');

  const id = String((await server.db.collection('orders').findOne({ orderNumber: order.orderNumber }))._id);
  const skip = await call('PATCH', `/admin/returns/${id}`, { token: adminToken, body: { status: 'refunded' } });
  assert.equal(skip.status, 409, 'cannot jump from requested to refunded');
  const reject = await call('PATCH', `/admin/returns/${id}`, { token: adminToken, body: { status: 'rejected' } });
  assert.equal(reject.status, 400, 'rejecting needs a note');
  const approve = await call('PATCH', `/admin/returns/${id}`, { token: adminToken, body: { status: 'approved' } });
  assert.equal(approve.status, 200, JSON.stringify(approve.body));
});

test('product alerts: sign-up is validated', async () => {
  const id = String(products[1]._id);
  assert.equal((await call('POST', '/product-alerts', { body: { productId: id, email: 'not-an-email', type: 'price_drop' } })).status, 400);
  assert.equal((await call('POST', '/product-alerts', { body: { productId: id, email: 'shopper@example.org', type: 'back_in_stock' } })).status, 409, 'item is in stock');
  assert.equal((await call('POST', '/product-alerts', { body: { productId: id, email: 'shopper@example.org', type: 'price_drop' } })).status, 201);
  assert.equal((await call('POST', '/product-alerts', { body: { productId: id, email: 'Shopper@example.org', type: 'price_drop' } })).status, 201, 'repeat sign-up is harmless');
  assert.equal(await server.db.collection('productalerts').countDocuments({ email: 'shopper@example.org' }), 1);
});

test('browser error reports are accepted and logged without personal data', async () => {
  assert.equal((await call('POST', '/client-errors', { body: {} })).status, 400);
  assert.equal((await call('POST', '/client-errors', { body: { message: 'Boom for jane.doe@example.org', source: 'window', page: '/cart?key=abc' } })).status, 204);
  await new Promise((r) => setTimeout(r, 200));
  const logs = server.logs();
  assert.match(logs, /Boom for j\*\*\*@example\.org/);
  assert.ok(!logs.includes('jane.doe@example.org'));
});
