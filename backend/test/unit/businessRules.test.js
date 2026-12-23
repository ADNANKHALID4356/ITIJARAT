// Pure business rules: pricing, returns, cash on delivery, alerts. No database needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { salePrice, promotedFields } = require('../../utils/promotionMath');
const { returnEligibility, parseReturnRequest, RETURN_WINDOW_DAYS } = require('../../services/returns');
const { cashOnDeliveryRefusal, advancePaymentRefusal, parseCheckoutUpdate, toCheckout } = require('../../services/checkoutSettings');
const { isDue } = require('../../services/productAlerts');

const DAY = 864e5;

test('salePrice: percent and fixed discounts, whole rupees, never below 1', () => {
  assert.equal(salePrice(10000, 'percent', 15), 8500);
  assert.equal(salePrice(999, 'percent', 33), 669);
  assert.equal(salePrice(5000, 'fixed', 750), 4250);
  assert.equal(salePrice(500, 'fixed', 900), 1);
});

test('promotedFields: crossed-out price is the higher of base price and original price', () => {
  assert.deepEqual(promotedFields({ price: 10000, originalPrice: 12000 }, { type: 'percent', value: 10 }), { price: 9000, originalPrice: 12000, discount: 25 });
  assert.deepEqual(promotedFields({ price: 10000, originalPrice: 0 }, { type: 'percent', value: 10 }), { price: 9000, originalPrice: 10000, discount: 10 });
});

const deliveredOrder = (daysAgo, extra = {}) => ({
  status: 'delivered',
  deliveredAt: new Date(Date.now() - daysAgo * DAY),
  cart: [
    { productId: 'a', title: 'Watch', quantity: 2, price: 5000 },
    { productId: 'b', title: 'Plate', quantity: 1, price: 1200 },
    { productId: 'c', title: 'Vase', quantity: 1, price: 900, status: 'cancelled_by_vendor' },
  ],
  ...extra,
});

test(`returns: allowed within ${RETURN_WINDOW_DAYS} days of delivery only`, () => {
  assert.equal(returnEligibility(deliveredOrder(1)).eligible, true);
  assert.equal(returnEligibility(deliveredOrder(RETURN_WINDOW_DAYS + 1)).eligible, false);
  assert.equal(returnEligibility({ ...deliveredOrder(1), status: 'shipped' }).eligible, false);
  assert.equal(returnEligibility(deliveredOrder(1, { returnRequest: { status: 'requested' } })).eligible, false);
});

test('returns: request is checked against the order', () => {
  const order = deliveredOrder(1);
  assert.match(parseReturnRequest(order, {}).error, /reason/);
  assert.match(parseReturnRequest(order, { reason: 'other' }).error, /Tell us/);
  assert.match(parseReturnRequest(order, { reason: 'damaged', items: [{ productId: 'zzz', quantity: 1 }] }).error, /not part of this order/);
  assert.match(parseReturnRequest(order, { reason: 'damaged', items: [{ productId: 'a', quantity: 3 }] }).error, /between 1 and 2/);
  assert.match(parseReturnRequest(order, { reason: 'damaged', items: [{ productId: 'c', quantity: 1 }] }).error, /not part of this order/, 'cancelled lines cannot be returned');
  const all = parseReturnRequest(order, { reason: 'damaged' }).value;
  assert.equal(all.items.length, 2);
  assert.equal(all.estimatedRefund, 2 * 5000 + 1200);
  const one = parseReturnRequest(order, { reason: 'wrong_item', items: [{ productId: 'a', quantity: 1 }] }).value;
  assert.equal(one.estimatedRefund, 5000);
});

test('cash on delivery: off, over the limit, outside Pakistan', () => {
  const on = (max = 0) => ({ cashOnDelivery: { enabled: true, maxOrderTotal: max } });
  assert.match(cashOnDeliveryRefusal({ cashOnDelivery: { enabled: false, maxOrderTotal: 0 } }, 100), /not available/);
  assert.match(cashOnDeliveryRefusal(on(20000), 20001, 'Pakistan'), /up to PKR 20,000/);
  assert.equal(cashOnDeliveryRefusal(on(20000), 20000, 'Pakistan'), null);
  assert.match(cashOnDeliveryRefusal(on(), 100, 'United Kingdom'), /addresses in Pakistan/);
  assert.equal(cashOnDeliveryRefusal(on(), 100, ' pakistan '), null);
});

test('cash on delivery: admin settings are validated', () => {
  assert.ok(parseCheckoutUpdate({}).error);
  assert.ok(parseCheckoutUpdate({ cashOnDelivery: { enabled: 'yes' } }).error);
  assert.ok(parseCheckoutUpdate({ cashOnDelivery: { enabled: true, maxOrderTotal: -1 } }).error);
  assert.ok(parseCheckoutUpdate({ cashOnDelivery: { enabled: true, maxOrderTotal: 12.5 } }).error);
  assert.deepEqual(parseCheckoutUpdate({ cashOnDelivery: { enabled: true, maxOrderTotal: '' } }).value,
    { advancePayment: { enabled: true }, cashOnDelivery: { enabled: true, maxOrderTotal: 0 } });
});

test('payment methods: admin switches each one, but never both off', () => {
  assert.ok(parseCheckoutUpdate({ advancePayment: { enabled: 'no' }, cashOnDelivery: { enabled: true } }).error);
  assert.match(parseCheckoutUpdate({ advancePayment: { enabled: false }, cashOnDelivery: { enabled: false } }).error, /at least one/);
  const advanceOff = toCheckout({ advancePayment: { enabled: false }, cashOnDelivery: { enabled: true } });
  assert.match(parseCheckoutUpdate({ cashOnDelivery: { enabled: false } }, advanceOff).error, /at least one/, 'omitted advancePayment keeps the saved value');
  assert.deepEqual(parseCheckoutUpdate({ advancePayment: { enabled: false }, cashOnDelivery: { enabled: true } }).value.advancePayment, { enabled: false });
  assert.equal(toCheckout(null).advancePayment.enabled, true, 'on by default for existing shops');
  assert.match(advancePaymentRefusal(advanceOff), /not available/);
  assert.equal(advancePaymentRefusal(toCheckout(null)), null);
});

test('product alerts fire only when the condition is met', () => {
  assert.equal(isDue({ type: 'back_in_stock' }, { stock: 0 }), false);
  assert.equal(isDue({ type: 'back_in_stock' }, { stock: 2 }), true);
  assert.equal(isDue({ type: 'back_in_stock' }, { stock: 2, isActive: false }), false);
  assert.equal(isDue({ type: 'price_drop', targetPrice: 1000 }, { price: 1000 }), false);
  assert.equal(isDue({ type: 'price_drop', targetPrice: 1000 }, { price: 999 }), true);
});
