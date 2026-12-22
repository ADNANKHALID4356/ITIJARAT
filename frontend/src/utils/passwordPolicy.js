/** Mirrors backend/utils/passwordPolicy.js: checked only where a password is chosen, never at sign-in. */
export const MIN_PASSWORD_LENGTH = 8;
export const PASSWORD_RULE = `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`;

/** Returns the reason a new password is not accepted, or '' when it is fine. */
export const passwordProblem = (password) =>
  typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH ? PASSWORD_RULE : '';
