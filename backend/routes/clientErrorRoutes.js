const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { reportError } = require('../services/errorReporter');

const router = express.Router();

// Browsers report at most a few errors per page; this stops anyone using the endpoint to flood logs.
const limit = rateLimit({ windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false });

const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

// POST /api/client-errors  { message, stack, source, page, componentStack }
router.post('/', limit, express.json({ limit: '16kb' }), (req, res) => {
  const body = req.body || {};
  const message = text(body.message, 500);
  if (!message) return res.status(400).json({ success: false });
  const err = new Error(message);
  err.name = text(body.name, 60) || 'BrowserError';
  err.stack = `${err.name}: ${message}\n${text(body.stack, 4000)}`;
  // the page path only: query strings can carry order keys or emails
  const page = text(body.page, 300).split('?')[0].split('#')[0];
  reportError(err, {
    source: `browser:${text(body.source, 20) || 'error'}`,
    path: page,
    extra: { userAgent: text(req.get('user-agent'), 200), componentStack: text(body.componentStack, 1500) || undefined },
  });
  res.status(204).end();
});

module.exports = router;
