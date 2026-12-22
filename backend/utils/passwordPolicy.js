/**
 * The one password rule for every account type (customers, admins, vendors).
 * The website mirrors it in frontend/src/utils/passwordPolicy.js.
 * Only applied where a password is chosen; sign-in never checks length, so
 * people with older, shorter passwords can still sign in and then change them.
 */
const MIN_PASSWORD_LENGTH = 8;
const PASSWORD_RULE = `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`;

/** Returns the reason a new password is not accepted, or null when it is fine. */
const passwordProblem = (password) =>
  typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH ? PASSWORD_RULE : null;

module.exports = { MIN_PASSWORD_LENGTH, PASSWORD_RULE, passwordProblem };
