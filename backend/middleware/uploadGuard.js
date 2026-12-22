// Defense-in-depth for user uploads.
//
// Multer configs across the codebase keep the client-supplied file extension
// and trust the client-supplied MIME type. Without this guard, a file named
// "x.html" (or a scripted SVG) uploaded through a public form would be served
// from our own origin and could run JavaScript with access to users' tokens.
//
// 1. uploadGuard  - only serves known media/document extensions, and sandboxes
//                   every upload response so even a disguised file cannot run.
// 2. safeImageFilter - strict multer fileFilter (extension AND MIME must match).
const path = require('path');

const SERVABLE_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.ico', '.svg',
  '.mp4', '.webm', '.mov',
  '.pdf',
]);

// Folders that are never public: payment receipts show bank and wallet details.
// They are served only through GET /api/orders/:id/receipt, after an access check.
const PRIVATE_FOLDERS = ['/payment-receipts/'];

const uploadGuard = (req, res, next) => {
  let lowerPath;
  try {
    lowerPath = decodeURIComponent(req.path).toLowerCase().replace(/\\/g, '/');
  } catch {
    return res.status(400).end(); // malformed escape sequence
  }
  if (PRIVATE_FOLDERS.some((folder) => lowerPath.includes(folder))) {
    return res.status(404).end();
  }
  const ext = path.extname(req.path).toLowerCase();
  if (!SERVABLE_EXTENSIONS.has(ext)) {
    return res.status(404).end();
  }
  // Applies even if the file content is HTML: the browser refuses to execute it.
  res.set('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.set('X-Content-Type-Options', 'nosniff');
  next();
};

const IMAGE_TYPES = {
  '.jpg': ['image/jpeg', 'image/jpg', 'image/pjpeg'],
  '.jpeg': ['image/jpeg', 'image/jpg', 'image/pjpeg'],
  '.png': ['image/png'],
  '.gif': ['image/gif'],
  '.webp': ['image/webp'],
  '.avif': ['image/avif'],
};

const DOCUMENT_TYPES = {
  ...IMAGE_TYPES,
  '.pdf': ['application/pdf'],
};

const makeFilter = (allowed, label) => (req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mimes = allowed[ext];
  if (mimes && mimes.includes(file.mimetype)) return cb(null, true);
  const err = new Error(`Only ${label} files are allowed`);
  err.status = 400;
  return cb(err, false);
};

const safeImageFilter = makeFilter(IMAGE_TYPES, 'JPG, PNG, GIF, WEBP or AVIF image');
const safeImageOrPdfFilter = makeFilter(DOCUMENT_TYPES, 'image or PDF');

module.exports = { PRIVATE_FOLDERS, uploadGuard, safeImageFilter, safeImageOrPdfFilter, SERVABLE_EXTENSIONS };
