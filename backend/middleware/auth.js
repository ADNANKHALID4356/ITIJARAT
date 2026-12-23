const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/jwt');

const extractBearer = (req) => {
  const header = req.headers['authorization'];
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
};

// Normalize the different token payload shapes (user, admin) into one object.
const toRequestUser = (payload) => ({
  userId: payload.userId || payload.id,
  id: payload.userId || payload.id, // backward compatibility
  email: payload.email,
  role: payload.role,
  name: payload.name,
});

const authenticateToken = (req, res, next) => {
  const token = extractBearer(req);
  if (!token) {
    return res.status(401).json({ message: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, payload) => {
    // Short-lived password-reset tokens must never work as login sessions.
    if (err || payload.purpose === 'password-reset') {
      return res.status(403).json({ message: 'Invalid or expired token' });
    }
    req.user = toRequestUser(payload);
    next();
  });
};

// Optional authentication - sets req.user when a valid token is present,
// otherwise continues as a guest.
const optionalAuthentication = (req, res, next) => {
  const token = extractBearer(req);
  if (!token) {
    req.user = null;
    return next();
  }

  jwt.verify(token, JWT_SECRET, (err, payload) => {
    req.user = err || payload.purpose === 'password-reset' ? null : toRequestUser(payload);
    next();
  });
};

const authenticateAdmin = (req, res, next) => {
  authenticateToken(req, res, () => {
    if (req.user && req.user.role === 'admin') return next();
    return res.status(403).json({ message: 'Admin access required' });
  });
};

module.exports = {
  authenticateToken,
  optionalAuthentication,
  authenticateAdmin,
};
