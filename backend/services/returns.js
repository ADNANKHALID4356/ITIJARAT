/**
 * Returns policy in one place: 30 days from delivery, site-wide.
 * Used by the customer request, the admin decisions and the order pages.
 */
const RETURN_WINDOW_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

const RETURN_REASONS = {
  damaged: 'Arrived damaged or faulty',
  wrong_item: 'Wrong item sent',
  not_as_described: 'Not as described',
  size_fit: 'Size or fit',
  changed_mind: 'Changed my mind',
  other: 'Something else',
};

// Which decision may follow which
const NEXT_STATUS = {
  requested: ['approved', 'rejected'],
  approved: ['received', 'rejected'],
  received: ['refunded'],
  rejected: [],
  refunded: [],
};

/** The delivery date: the order's own, else the latest item delivery, else when it was marked delivered. */
const deliveredOn = (order) => {
  if (order.deliveredAt) return new Date(order.deliveredAt);
  const itemDates = (order.cart || []).map((i) => i.deliveredAt).filter(Boolean).map((d) => new Date(d).getTime());
  if (itemDates.length) return new Date(Math.max(...itemDates));
  return order.status === 'delivered' && order.updatedAt ? new Date(order.updatedAt) : null;
};

/** { eligible, reason, deadline } for asking to return this order now. */
const returnEligibility = (order, now = new Date()) => {
  if (order.returnRequest?.status) return { eligible: false, reason: 'A return has already been requested for this order' };
  if (order.status !== 'delivered') return { eligible: false, reason: 'Returns can be requested once the order is delivered' };
  const delivered = deliveredOn(order);
  if (!delivered) return { eligible: false, reason: 'Returns can be requested once the order is delivered' };
  const deadline = new Date(delivered.getTime() + RETURN_WINDOW_DAYS * DAY);
  if (now > deadline) return { eligible: false, reason: `The ${RETURN_WINDOW_DAYS}-day return period for this order has ended`, deadline };
  return { eligible: true, deadline };
};

/**
 * Checks a customer's request against the order. Returns { value } or { error }.
 * items: [{ productId, quantity }]; empty or missing means every item.
 */
const parseReturnRequest = (order, body = {}) => {
  const reason = String(body.reason || '');
  if (!RETURN_REASONS[reason]) return { error: 'Choose a reason for the return' };
  const details = String(body.details || '').trim().slice(0, 1000);
  if (reason === 'other' && !details) return { error: 'Tell us a little about the problem' };

  const lines = (order.cart || []).filter((i) => !String(i.status || '').startsWith('cancelled'));
  const wanted = Array.isArray(body.items) && body.items.length ? body.items : lines.map((i) => ({ productId: String(i.productId || i.product), quantity: i.quantity }));
  const items = [];
  for (const w of wanted) {
    const line = lines.find((i) => String(i.productId || i.product) === String(w.productId));
    const quantity = Number(w.quantity);
    if (!line) return { error: 'An item in the request is not part of this order' };
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > line.quantity) return { error: `Choose between 1 and ${line.quantity} of ${line.title}` };
    if (items.some((i) => String(i.productId) === String(w.productId))) return { error: 'Each item can be listed once' };
    items.push({ productId: line.productId || line.product, title: line.title, quantity, price: line.price });
  }
  if (!items.length) return { error: 'Choose at least one item to return' };
  const estimatedRefund = items.reduce((sum, i) => sum + (i.price || 0) * i.quantity, 0);
  return { value: { reason, details, items, estimatedRefund } };
};

/** What the shop page needs to show: the request (if any) and whether one can be made. */
const returnSummary = (order, now = new Date()) => {
  const rr = order.returnRequest;
  const { eligible, reason, deadline } = returnEligibility(order, now);
  return {
    windowDays: RETURN_WINDOW_DAYS,
    canRequest: eligible,
    unavailableReason: eligible ? null : reason,
    deadline: deadline || null,
    request: rr?.status ? {
      status: rr.status,
      reason: rr.reason,
      reasonLabel: RETURN_REASONS[rr.reason] || rr.reason,
      details: rr.details,
      items: rr.items,
      estimatedRefund: rr.estimatedRefund,
      refundAmount: rr.refundAmount,
      customerNote: rr.customerNote,
      requestedAt: rr.requestedAt,
      updatedAt: rr.updatedAt,
    } : null,
  };
};

module.exports = { RETURN_WINDOW_DAYS, RETURN_REASONS, NEXT_STATUS, deliveredOn, returnEligibility, parseReturnRequest, returnSummary };
