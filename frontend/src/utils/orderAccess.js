/**
 * Proof that this browser may open an order (matches backend/services/orderAccess.js).
 *
 * - The private key from checkout or the order email link is kept in localStorage,
 *   so the buyer can reopen the order on this device without an account.
 * - An email typed into the tracking form is kept only for this browser tab.
 */
const KEYS = 'orderKeys';
const EMAILS = 'orderEmails';
const MAX_KEYS = 25;

const read = (store, name) => {
  try { return JSON.parse(store.getItem(name)) || {}; } catch { return {}; }
};

export const rememberOrderKey = (orderNumber, key) => {
  if (!orderNumber || !key) return;
  const keys = read(localStorage, KEYS);
  delete keys[orderNumber];
  // newest last; keep the most recent orders only
  const entries = [...Object.entries(keys), [orderNumber, key]].slice(-MAX_KEYS);
  localStorage.setItem(KEYS, JSON.stringify(Object.fromEntries(entries)));
};

export const rememberOrderEmail = (orderNumber, email) => {
  if (!orderNumber || !email) return;
  sessionStorage.setItem(EMAILS, JSON.stringify({ ...read(sessionStorage, EMAILS), [orderNumber]: email.trim() }));
};

/** Request headers that prove access to `orderNumber`, if this browser has any. */
export const orderAccessHeaders = (orderNumber) => {
  const headers = {};
  const key = read(localStorage, KEYS)[orderNumber];
  const email = read(sessionStorage, EMAILS)[orderNumber];
  if (key) headers['X-Order-Key'] = key;
  if (email) headers['X-Order-Email'] = email;
  return headers;
};

/** True when the server wants the order's email before showing it. */
export const needsOrderEmail = (error) => error?.response?.data?.verify === true;
