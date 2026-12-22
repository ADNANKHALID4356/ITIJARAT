/**
 * Keeps personal data and secrets out of server logs.
 *
 * The codebase logs through console.* in about 2000 places, so instead of
 * changing each call, installLogging() wraps the console once at startup:
 *  - every argument is redacted: emails, phone numbers, JWTs, bearer tokens,
 *    and values under keys such as password, token, otp, phone or address;
 *  - in production, log/info/debug are dropped unless LOG_LEVEL=debug or info.
 * Set LOG_REDACT=false to see raw values while debugging locally.
 */
const util = require('util');

const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g;
const BEARER = /\b(Bearer)\s+[A-Za-z0-9._~+/-]+=*/gi;
// Pakistani mobiles (03xx..., 923xx...) and any number written with a leading +
const PHONE = /(?<![\w./-])(?:\+\d[\d\s-]{7,15}\d|(?:0|92)3\d{2}[\s-]?\d{7})(?![\w-])/g;

const SECRET_KEY = /pass(word)?|secret|token|otp|^code$|authorization|cookie|api[-_]?key|cvv|card[-_]?number|accesskey|loginCode/i;
const EMAIL_KEY = /e-?mail/i;
const PHONE_KEY = /phone|mobile|whatsapp|contactNumber/i;
const ADDRESS_KEY = /^(address|street|shippingAddress|billingAddress|addressLine\d?)$/i;

const maskEmail = (s) => s.replace(EMAIL, '$1***@$2');
const maskPhone = (s) => s.replace(PHONE, (m) => `***${m.replace(/\D/g, '').slice(-2)}`);

const redactString = (s) => maskPhone(maskEmail(s.replace(JWT, '[jwt]').replace(BEARER, '$1 [token]')));

const redact = (value, key = '', depth = 0, seen = new WeakSet()) => {
  if (value === null || value === undefined) return value;
  if (key && SECRET_KEY.test(key)) return '[redacted]';
  if (typeof value === 'string') {
    if (key && ADDRESS_KEY.test(key)) return '[address]';
    if (key && PHONE_KEY.test(key)) return `***${value.replace(/\D/g, '').slice(-2)}`;
    if (key && EMAIL_KEY.test(key)) return maskEmail(value) === value ? '[email]' : maskEmail(value);
    return redactString(value);
  }
  if (typeof value !== 'object') return value;
  if (depth > 6) return '[…]';
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (value instanceof Error) {
    const out = new Error(redactString(value.message || ''));
    out.name = value.name;
    out.stack = redactString(value.stack || '');
    if (value.code) out.code = value.code;
    return out;
  }
  if (Buffer.isBuffer(value)) return `[buffer ${value.length}B]`;
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, '', depth + 1, seen));
  // Mongoose documents and other class instances: log their plain data
  const plain = typeof value.toObject === 'function' ? value.toObject() : value;
  const out = {};
  for (const [k, v] of Object.entries(plain)) {
    if (ADDRESS_KEY.test(k) && v && typeof v === 'object') { out[k] = '[address]'; continue; }
    out[k] = redact(v, k, depth + 1, seen);
  }
  return out;
};

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

let installed = false;
const installLogging = () => {
  if (installed) return;
  installed = true;
  const isProd = process.env.NODE_ENV === 'production';
  const threshold = LEVELS[process.env.LOG_LEVEL] || (isProd ? LEVELS.warn : LEVELS.debug);
  const shouldRedact = process.env.LOG_REDACT !== 'false';
  const original = { log: console.log, info: console.info, debug: console.debug, warn: console.warn, error: console.error };
  const wrap = (method, level) => {
    if (LEVELS[level] < threshold) return () => {};
    return (...args) => {
      const safe = shouldRedact ? args.map((a) => redact(a)) : args;
      original[method](util.formatWithOptions({ depth: 5, breakLength: 160 }, ...safe));
    };
  };
  console.debug = wrap('debug', 'debug');
  console.log = wrap('log', 'info');
  console.info = wrap('info', 'info');
  console.warn = wrap('warn', 'warn');
  console.error = wrap('error', 'error');
};

module.exports = { installLogging, redact, redactString };
