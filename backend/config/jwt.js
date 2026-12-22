// Single source of truth for the JWT signing secret.
//
// In production the server refuses to start without a strong JWT_SECRET, so a
// missing env var can never silently fall back to a guessable key (which would
// let anyone forge admin tokens). In development a fixed local key is used so
// the app still boots from a fresh checkout.
require('dotenv').config();

const DEV_FALLBACK = 'it-local-dev-only-secret-do-not-use-in-production';
const MIN_LENGTH = 32;

function resolveSecret() {
  const secret = process.env.JWT_SECRET;
  const isProd = process.env.NODE_ENV === 'production';

  if (!secret) {
    if (isProd) {
      throw new Error('JWT_SECRET must be set in production');
    }
    console.warn('⚠️  JWT_SECRET not set - using local development key');
    return DEV_FALLBACK;
  }

  if (isProd && secret.length < MIN_LENGTH) {
    throw new Error(`JWT_SECRET must be at least ${MIN_LENGTH} characters in production`);
  }

  return secret;
}

const JWT_SECRET = resolveSecret();

module.exports = { JWT_SECRET };
