/**
 * Returns: customers ask from their order page, admins decide.
 * Policy (30 days from delivery) lives in services/returns.js.
 */
const mongoose = require('mongoose');
const Order = require('../models/Order');
const { checkOrderAccess, denyOrder } = require('../services/orderAccess');
const { NEXT_STATUS, RETURN_REASONS, parseReturnRequest, returnEligibility, returnSummary } = require('../services/returns');
const { emailService } = require('../services/emailService');

const RETURN_FIELDS = 'orderNumber email name status deliveredAt updatedAt cart totalAmount returnRequest';

const findOrder = (id, extra = '') => {
  const select = `${RETURN_FIELDS} ${extra}`.trim();
  return /^[a-f0-9]{24}$/i.test(String(id))
    ? Order.findById(id).select(select)
    : Order.findOne({ orderNumber: String(id) }).select(select);
};

const notify = (order) => {
  // A failed email must not undo the decision
  emailService.sendReturnUpdate(order.email, order).catch((err) => console.error('Return email failed:', err.message));
};

// @route GET /api/orders/:id/return   (order owner, key or email proof, or admin)
const getReturnStatus = async (req, res) => {
  try {
    const order = await findOrder(req.params.id, '+accessKeyHash');
    if (!(await checkOrderAccess(req, order)).allowed) return denyOrder(req, res);
    res.set('Cache-Control', 'private, no-store');
    return res.json({ success: true, data: { ...returnSummary(order), reasons: RETURN_REASONS } });
  } catch (err) {
    console.error('Return status failed:', err.message);
    return res.status(500).json({ success: false, message: 'Could not load the return details' });
  }
};

// @route POST /api/orders/:id/return
const requestReturn = async (req, res) => {
  try {
    const order = await findOrder(req.params.id, '+accessKeyHash');
    const access = await checkOrderAccess(req, order);
    if (!access.allowed) return denyOrder(req, res);

    const { eligible, reason } = returnEligibility(order);
    if (!eligible) return res.status(409).json({ success: false, message: reason });

    const { value, error } = parseReturnRequest(order, req.body);
    if (error) return res.status(400).json({ success: false, message: error });

    const now = new Date();
    const by = access.via === 'admin' ? `admin:${req.user.email || req.user.id}` : 'customer';
    // Only set if still empty, so two quick submits cannot both succeed
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, 'returnRequest.status': { $exists: false } },
      { $set: { returnRequest: { status: 'requested', ...value, requestedAt: now, updatedAt: now, history: [{ status: 'requested', at: now, by }] } } },
      { new: true, runValidators: true }
    ).select(RETURN_FIELDS);
    if (!updated) return res.status(409).json({ success: false, message: 'A return has already been requested for this order' });

    notify(updated);
    res.set('Cache-Control', 'private, no-store');
    return res.status(201).json({ success: true, message: 'Return requested', data: returnSummary(updated) });
  } catch (err) {
    console.error('Return request failed:', err.message);
    return res.status(500).json({ success: false, message: 'Could not send your return request. Please try again.' });
  }
};

// @route GET /api/admin/returns?status=requested&page=1
const listReturns = async (req, res) => {
  try {
    const status = String(req.query.status || '');
    const filter = { 'returnRequest.status': NEXT_STATUS[status] ? status : { $exists: true } };
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = 25;
    const [orders, total, counts] = await Promise.all([
      Order.find(filter).select(`${RETURN_FIELDS} phone paymentMethod totalAmount`).sort({ 'returnRequest.requestedAt': -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Order.countDocuments(filter),
      Order.aggregate([{ $match: { 'returnRequest.status': { $exists: true } } }, { $group: { _id: '$returnRequest.status', n: { $sum: 1 } } }]),
    ]);
    return res.json({
      success: true,
      data: {
        returns: orders.map((o) => ({
          orderId: o._id, orderNumber: o.orderNumber, customer: o.name, email: o.email, phone: o.phone,
          paymentMethod: o.paymentMethod, totalAmount: o.totalAmount, deliveredAt: o.deliveredAt,
          ...o.returnRequest, reasonLabel: RETURN_REASONS[o.returnRequest.reason] || o.returnRequest.reason,
          nextStatuses: NEXT_STATUS[o.returnRequest.status] || [],
        })),
        counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
        page, pages: Math.max(1, Math.ceil(total / limit)), total,
      },
    });
  } catch (err) {
    console.error('List returns failed:', err.message);
    return res.status(500).json({ success: false, message: 'Could not load returns' });
  }
};

// @route PATCH /api/admin/returns/:orderId   body: { status, customerNote?, refundAmount? }
const decideReturn = async (req, res) => {
  try {
    const { orderId } = req.params;
    if (!mongoose.isValidObjectId(orderId)) return res.status(400).json({ success: false, message: 'Invalid order' });
    const order = await findOrder(orderId);
    if (!order?.returnRequest?.status) return res.status(404).json({ success: false, message: 'No return request on this order' });

    const status = String(req.body.status || '');
    const current = order.returnRequest.status;
    if (!(NEXT_STATUS[current] || []).includes(status)) {
      return res.status(409).json({ success: false, message: `A ${current} return cannot be changed to ${status || 'that'}` });
    }
    const customerNote = String(req.body.customerNote || '').trim().slice(0, 1000);
    if (status === 'rejected' && !customerNote) return res.status(400).json({ success: false, message: 'Tell the customer why the return was not approved' });

    const set = { 'returnRequest.status': status, 'returnRequest.updatedAt': new Date() };
    if (customerNote) set['returnRequest.customerNote'] = customerNote;
    if (status === 'refunded') {
      const amount = req.body.refundAmount === undefined || req.body.refundAmount === '' ? order.returnRequest.estimatedRefund : Number(req.body.refundAmount);
      if (!Number.isFinite(amount) || amount < 0 || amount > (order.totalAmount ?? Infinity)) {
        return res.status(400).json({ success: false, message: 'Enter a refund amount between 0 and the order total' });
      }
      set['returnRequest.refundAmount'] = Math.round(amount);
    }

    // Matches only if nobody changed it meanwhile
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, 'returnRequest.status': current },
      { $set: set, $push: { 'returnRequest.history': { status, at: new Date(), by: req.user?.email || 'admin', note: customerNote || undefined } } },
      { new: true, runValidators: true }
    ).select(RETURN_FIELDS);
    if (!updated) return res.status(409).json({ success: false, message: 'This return was just changed by someone else. Reload and try again.' });

    notify(updated);
    return res.json({ success: true, message: `Return ${status}`, data: { status, nextStatuses: NEXT_STATUS[status] } });
  } catch (err) {
    console.error('Return decision failed:', err.message);
    return res.status(500).json({ success: false, message: 'Could not save the decision' });
  }
};

module.exports = { getReturnStatus, requestReturn, listReturns, decideReturn };
