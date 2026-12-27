/**
 * Sold-units counter (services/salesCounter.js) against a throwaway database.
 * MongoDB: TEST_MONGODB_URL (default mongodb://127.0.0.1:27017).
 */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.CLOUDFLARE_API_TOKEN = '';
process.env.CLOUDFLARE_ZONE_ID = '';

const Product = require('../../models/Product');
const Order = require('../../models/Order');
const JobState = require('../../models/JobState');
const { recalculate, recalculateAll, syncChangedOrders, setManualSales } = require('../../services/salesCounter');
const { stripComputedFields, stripVendorProtectedFields } = require('../../utils/productWriteGuard');

const base = (process.env.TEST_MONGODB_URL || 'mongodb://127.0.0.1:27017').replace(/\/+$/, '');
const uri = `${base}/it_test_sales_${process.pid}_${Date.now()}`;
const { ObjectId } = mongoose.Types;

let seq = 0;
const product = async (extra = {}) => {
  const _id = new ObjectId();
  await Product.collection.insertOne({ _id, title: `P${++seq}`, price: 100, ...extra });
  return _id;
};
const order = (fields) => Order.collection.insertOne({
  orderNumber: `T-${++seq}`, email: 'buyer@example.org', status: 'placed', updatedAt: new Date(), createdAt: new Date(), ...fields
});
const line = (productId, quantity, status = 'placed') => ({ productId, quantity, status, price: 100 });
const shown = async (id) => (await Product.findById(id).select('salesCount autoSalesCount manualSalesCount').lean());

before(async () => { await mongoose.connect(uri); });
after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
beforeEach(async () => { await Promise.all([Product.deleteMany({}), Order.collection.deleteMany({}), JobState.deleteMany({})]); });

test('counts delivered orders and delivered items only', async () => {
  const p = await product();
  await order({ status: 'delivered', cart: [line(p, 2)] });                 // 2
  await order({ status: 'shipped', cart: [line(p, 1, 'delivered')] });      // item delivered: 1
  await order({ status: 'delivered', cart: [line(p, 4, 'cancelled')] });    // cancelled item: 0
  for (const status of ['placed', 'processing', 'shipped', 'cancelled', 'cancelled_by_customer', 'cancelled_by_user']) {
    await order({ status, cart: [line(p, 5)] });                            // not delivered: 0
  }
  await recalculate([p]);
  assert.deepEqual(await shown(p), { _id: p, salesCount: 3, autoSalesCount: 3 });
});

test('split orders are counted once (parts copy the original items)', async () => {
  const p = await product();
  const original = new ObjectId();
  await order({ _id: original, status: 'delivered', cart: [line(p, 2)] });
  await order({ status: 'delivered', parentOrderId: original, partialOrderType: 'admin_part', cart: [line(p, 2, 'delivered')] });
  await recalculate([p]);
  assert.equal((await shown(p)).salesCount, 2);
});

test('received or refunded returns are subtracted once, requested ones are not', async () => {
  const p = await product();
  const q = await product();
  await order({ status: 'delivered', cart: [line(p, 3)], returnRequest: { status: 'refunded', items: [{ productId: p, quantity: 1 }] } });
  await order({ status: 'delivered', cart: [line(p, 2)], returnRequest: { status: 'requested', items: [{ productId: p, quantity: 2 }] } });
  // Same product in two lines (two sizes), one unit returned: 3 - 1, not 3 - 2
  await order({ status: 'delivered', cart: [line(q, 1), line(q, 2)], returnRequest: { status: 'received', items: [{ productId: q, quantity: 1 }] } });
  await recalculate([p, q]);
  assert.equal((await shown(p)).salesCount, 2 + 2);
  assert.equal((await shown(q)).salesCount, 2);
});

test('recalculating again changes nothing (no double counting)', async () => {
  const p = await product();
  await order({ status: 'delivered', cart: [line(p, 2)] });
  assert.equal(await recalculate([p]), 1);
  assert.equal(await recalculate([p]), 0);
  assert.equal((await recalculateAll()).changed, 0);
  assert.equal((await shown(p)).salesCount, 2);
});

test('manual units add to delivered units, are validated and logged', async () => {
  const admin = new ObjectId();
  const p = await product();
  await order({ status: 'delivered', cart: [line(p, 2)] });
  await recalculate([p]);

  const updated = await setManualSales({ productId: String(p), value: 10, reason: 'Sold at the Lahore expo', adminId: String(admin) });
  assert.equal(updated.salesCount, 12);
  assert.equal(updated.manualSalesLog[0].from, 0);
  assert.equal(updated.manualSalesLog[0].to, 10);
  assert.equal(String(updated.manualSalesLog[0].by), String(admin));

  for (const value of [-1, 1.5, 1000001, '5', null]) {
    await assert.rejects(setManualSales({ productId: String(p), value, adminId: String(admin) }), /whole number/);
  }
  await assert.rejects(setManualSales({ productId: String(new ObjectId()), value: 1 }), /not found/);
  await assert.rejects(setManualSales({ productId: 'nope', value: 1 }), /Invalid product id/);

  // A later recount keeps the manual figure
  await order({ status: 'delivered', cart: [line(p, 1)] });
  await recalculate([p]);
  assert.deepEqual(await shown(p), { _id: p, salesCount: 13, autoSalesCount: 3, manualSalesCount: 10 });
});

test('the manual log keeps the last 20 changes', async () => {
  const p = await product();
  for (let i = 1; i <= 22; i++) await setManualSales({ productId: String(p), value: i });
  const doc = await Product.findById(p).select('manualSalesLog').lean();
  assert.equal(doc.manualSalesLog.length, 20);
  assert.equal(doc.manualSalesLog[0].to, 22);
});

test('sync picks up orders changed since the last run', async () => {
  const p = await product();
  const o = new ObjectId();
  await order({ _id: o, status: 'shipped', cart: [line(p, 2)], updatedAt: new Date(Date.now() - 3600e3) });
  await syncChangedOrders(); // first run: full recount
  assert.equal((await shown(p)).salesCount ?? 0, 0); // never sold: the field may not exist yet

  await Order.updateOne({ _id: o }, { $set: { status: 'delivered' } }); // timestamps bump updatedAt
  await syncChangedOrders();
  assert.equal((await shown(p)).salesCount, 2);
});

test('product forms cannot set ratings, sales, owner or approval', () => {
  const body = { title: 'x', price: 5, rating: 5, reviewCount: 99, salesCount: 999, autoSalesCount: 1, manualSalesCount: 1, manualSalesLog: [], vendor: 'other', approvalStatus: 'approved' };
  assert.deepEqual(stripComputedFields({ ...body }), { title: 'x', price: 5, vendor: 'other', approvalStatus: 'approved' });
  assert.deepEqual(stripVendorProtectedFields({ ...body }), { title: 'x', price: 5 });
});
