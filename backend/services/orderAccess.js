/**
 * Who may see an order.
 *
 * An order holds a customer's name, phone and address, so it is shown only to:
 *  - an admin;
 *  - the signed-in customer who placed it (same email);
 *  - whoever gives the order's email with the order number (the usual guest
 *    "track my order" check);
 *  - the browser that placed it, which keeps a random order key. Only a hash of
 *    the key is stored, like a password.
 *
 * A missing order and a failed check give the same answer, so order numbers
 * cannot be probed.
 */
const crypto = require('crypto');
const mongoose = require('mongoose');

const hashKey = (key) => crypto.createHash('sha256').update(String(key)).digest('hex');

/** A new random key and the hash to store. */
const newAccessKey = () => {
  const key = crypto.randomBytes(24).toString('base64url');
  return { key, hash: hashKey(key) };
};

/** Hard-to-guess, practically unique order number, e.g. ORD-MB3K2T9QX7A41F. */
const newOrderNumber = () =>
  `ORD-${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

const sameText = (a, b) => Boolean(a && b) && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

const sameHash = (stored, key) => {
  if (!stored || !key) return false;
  const a = Buffer.from(stored, 'hex');
  const b = Buffer.from(hashKey(key), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/** The order key and email a request offers: header or query string. */
const credentials = (req) => ({
  key: req.get('x-order-key') || req.query.key || null,
  email: req.get('x-order-email') || req.query.email || null
});

/** The signed-in customer's email; older tokens carry only the user id. */
const userEmail = async (user) => {
  if (!user) return null;
  if (user.email) return user.email;
  const id = user.userId || user.id;
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
  const found = await mongoose.model('User').findById(id).select('email').lean();
  return found?.email || null;
};

/**
 * @param {object} req   Express request; req.user set by optional authentication
 * @param {object} order the order, loaded with `+accessKeyHash`
 * @returns {Promise<{ allowed: boolean, via?: string }>}
 */
const checkOrderAccess = async (req, order) => {
  if (!order) return { allowed: false };
  if (req.user?.role === 'admin') return { allowed: true, via: 'admin' };
  const { key, email } = credentials(req);
  if (sameHash(order.accessKeyHash, key)) return { allowed: true, via: 'key' };
  if (sameText(order.email, email)) return { allowed: true, via: 'email' };
  if (sameText(order.email, await userEmail(req.user))) return { allowed: true, via: 'account' };
  return { allowed: false };
};

/**
 * Sends the one "can't show this order" answer. `verify: true` tells the page
 * to ask for the order's email address.
 */
const denyOrder = (req, res) => {
  const { key, email } = credentials(req);
  const tried = Boolean(key || email);
  return res.status(tried ? 404 : 403).json({
    success: false,
    verify: true,
    message: tried
      ? 'No order matches that order number and email address.'
      : 'Enter the email address used for this order to see it.'
  });
};

/** Never send the stored key hash to anyone. */
const publicOrder = (order) => {
  const plain = typeof order?.toObject === 'function' ? order.toObject() : { ...order };
  delete plain.accessKeyHash;
  // Who decided a return is for staff only
  if (plain.returnRequest) plain.returnRequest = { ...plain.returnRequest, history: undefined };
  return plain;
};

module.exports = { newAccessKey, newOrderNumber, checkOrderAccess, denyOrder, publicOrder, hashKey };
