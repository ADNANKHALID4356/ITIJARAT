// HTTP security layer: security headers, CORS allowlist and rate limiting.
//
// Deployment topology in production is Cloudflare -> nginx (localhost) -> Node,
// so the visitor's address arrives in CF-Connecting-IP / X-Forwarded-For.
const helmet = require('helmet');
const cors = require('cors');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const isProd = process.env.NODE_ENV === 'production';

// ---------------------------------------------------------------------------
// Client IP resolution (used as the rate-limit key)
// ---------------------------------------------------------------------------
const clientKey = (req) => {
  const cfIp = req.headers['cf-connecting-ip'];
  const ip = (typeof cfIp === 'string' && cfIp) || req.ip || '';
  // ipKeyGenerator collapses IPv6 addresses to their /56 subnet so a single
  // client cannot dodge the limiter by rotating through its IPv6 range.
  return ipKeyGenerator(ip);
};

const limiter = (options) =>
  rateLimit({
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: clientKey,
    handler: (req, res, _next, opts) =>
      res.status(opts.statusCode).json({
        success: false,
        message: opts.message,
        retryAfter: Math.ceil(opts.windowMs / 1000),
      }),
    ...options,
  });

// ---------------------------------------------------------------------------
// CORS
// ---------------------------------------------------------------------------
const parseOrigins = (value) =>
  (value || '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);

const buildAllowedOrigins = () => {
  const origins = new Set([
    ...parseOrigins(process.env.CLIENT_URL),
    ...parseOrigins(process.env.ADMIN_URL),
    ...parseOrigins(process.env.SITE_URL),
  ]);

  if (isProd) {
    // Always allow the canonical production domains.
    origins.add('https://internationaltijarat.com');
    origins.add('https://www.internationaltijarat.com');
  } else {
    ['3000', '3001', '4173', '5173', '5174'].forEach((port) => {
      origins.add(`http://localhost:${port}`);
      origins.add(`http://127.0.0.1:${port}`);
    });
  }
  return origins;
};

const allowedOrigins = buildAllowedOrigins();

const corsMiddleware = cors({
  origin(origin, callback) {
    // Same-origin requests, curl, server-to-server and mobile apps send no Origin.
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    if (!isProd) console.warn(`⚠️  CORS: rejected origin ${origin}`);
    // Respond without CORS headers (browser blocks it) instead of throwing a 500.
    return callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: [
    'Origin',
    'X-Requested-With',
    'Content-Type',
    'Accept',
    'Authorization',
    'Cache-Control',
    'X-Auth-Token',
    'x-admin-token',
    'x-admin-impersonation',
    'X-Order-Key', // private key for reopening an order (services/orderAccess.js)
    'X-Order-Email',
  ],
  exposedHeaders: ['Content-Range', 'X-Content-Range'],
  maxAge: 86400,
});

// ---------------------------------------------------------------------------
// Security headers
// ---------------------------------------------------------------------------
// Enforced. The shop pages get their own policy from the build
// (frontend/csp.config.js) and nginx; this one covers API responses.
// Set CSP_REPORT_ONLY=true to only report while debugging a new tag.
const cspDirectives = {
  defaultSrc: ["'self'"],
  baseUri: ["'self'"],
  objectSrc: ["'none'"],
  frameAncestors: ["'self'"],
  formAction: ["'self'"],
  scriptSrc: [
    "'self'",
    "'unsafe-inline'",
    'https://www.googletagmanager.com',
    'https://www.google-analytics.com',
    'https://connect.facebook.net',
  ],
  styleSrc: ["'self'", "'unsafe-inline'"],
  fontSrc: ["'self'", 'data:'],
  imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
  connectSrc: [
    "'self'",
    'https://internationaltijarat.com',
    'https://www.google-analytics.com',
    'https://*.google-analytics.com',
    'https://www.googletagmanager.com',
    'https://www.facebook.com',
  ],
  frameSrc: ["'self'", 'https://www.googletagmanager.com', 'https://www.facebook.com'],
  upgradeInsecureRequests: isProd ? [] : null,
};

const helmetMiddleware = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: cspDirectives,
    reportOnly: process.env.CSP_REPORT_ONLY === 'true',
  },
  // Images/uploads are consumed cross-origin by the SPA and by CDNs.
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginEmbedderPolicy: false,
  // OAuth / payment popups need to be able to talk back to the opener.
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  // HSTS only makes sense over HTTPS.
  strictTransportSecurity: isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
});

// ---------------------------------------------------------------------------
// Rate limits
// ---------------------------------------------------------------------------
const apiLimiter = limiter({
  windowMs: 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_PER_MINUTE) || 300,
  message: 'Too many requests, please slow down.',
  skip: (req) => req.path === '/health' || req.method === 'OPTIONS',
});

// Brute-force protection for credentials and one-time codes: only failed
// attempts count, so legitimate users are never locked out by their own logins.
const credentialLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.CREDENTIAL_LIMIT) || 10,
  skipSuccessfulRequests: true,
  message: 'Too many attempts. Please wait 15 minutes and try again.',
});

// Anything that sends an email (OTP, password reset) costs money/reputation.
const emailLimiter = limiter({
  windowMs: 10 * 60 * 1000,
  limit: Number(process.env.EMAIL_LIMIT) || 5,
  message: 'Too many email requests. Please wait a few minutes.',
});

// Looking up an order by number and email: only failed lookups count, so
// guessing emails or numbers is slowed down while real customers are not.
const orderLookupLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.ORDER_LOOKUP_LIMIT) || 20,
  skipSuccessfulRequests: true,
  message: 'Too many attempts. Please wait 15 minutes and try again.',
});

const orderLimiter = limiter({
  windowMs: 5 * 60 * 1000,
  limit: Number(process.env.ORDER_LIMIT) || 10,
  message: 'Too many orders placed. Please wait before placing another.',
});

// ---------------------------------------------------------------------------
// NoSQL injection guard
// ---------------------------------------------------------------------------
// Controllers pass request data straight into Mongo queries; a body such as
// {"email": {"$ne": null}} would otherwise turn a lookup into a match-anything
// query. Strip operator ($-prefixed) and dotted keys from all user input.
const sanitize = (value, depth = 0) => {
  if (depth > 20 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    value.forEach((v, i) => { value[i] = sanitize(v, depth + 1); });
    return value;
  }
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete value[key];
    } else {
      value[key] = sanitize(value[key], depth + 1);
    }
  }
  return value;
};

const mongoSanitize = (req, res, next) => {
  if (req.body) sanitize(req.body);
  if (req.params) sanitize(req.params);
  if (req.query) sanitize(req.query);
  next();
};

// ---------------------------------------------------------------------------
// Production 5xx scrubbing
// ---------------------------------------------------------------------------
// ~230 handlers return `error: err.message` (and some `stack`) on 500s, which
// leaks database/file-system internals. In production every 5xx JSON body is
// replaced by a generic one; the details are logged server-side instead.
const hideServerErrors = (req, res, next) => {
  if (!isProd) return next();
  const json = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 500 && body && typeof body === 'object') {
      // eslint-disable-next-line global-require
      require('../services/errorReporter').reportError(new Error(String(body.error || body.message || 'Server error')), { method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode });
      return json({ success: false, message: 'Something went wrong. Please try again later.' });
    }
    return json(body);
  };
  next();
};

const writeOnly = (mw) => (req, res, next) =>
  req.method === 'GET' || req.method === 'HEAD' ? next() : mw(req, res, next);

const applySecurity = (app) => {
  // Trust only the local reverse proxy (nginx) so req.ip cannot be spoofed
  // by a client-supplied X-Forwarded-For header.
  app.set('trust proxy', 'loopback');
  app.disable('x-powered-by');

  app.use(hideServerErrors);
  app.use(helmetMiddleware);
  app.use(corsMiddleware);

  app.use('/api', apiLimiter);

  [
    '/api/auth/login',
    '/api/auth/register',
    '/api/auth/verify-reset-otp',
    '/api/auth/reset-password',
    '/api/vendors/login',
    '/api/admin/login',
    '/api/email-verification/verify-customer-otp',
    '/api/email-verification/verify-vendor-otp',
  ].forEach((path) => app.use(path, credentialLimiter));

  [
    '/api/auth/forgot-password',
    '/api/email-verification/send-customer-otp',
    '/api/email-verification/send-vendor-otp',
    '/api/email-verification/resend-otp',
    '/api/contact',
    '/api/newsletter/subscribe',
    '/api/product-alerts',
  ].forEach((path) => app.use(path, writeOnly(emailLimiter)));

  ['/api/orders/create', '/api/orders/with-receipt'].forEach((path) =>
    app.use(path, writeOnly(orderLimiter))
  );
  // POST /api/orders (exact path) also creates an order.
  app.post('/api/orders', orderLimiter);
};

module.exports = { applySecurity, mongoSanitize, allowedOrigins, orderLookupLimiter };
