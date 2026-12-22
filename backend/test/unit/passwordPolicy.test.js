const test = require('node:test');
const assert = require('node:assert/strict');
const { MIN_PASSWORD_LENGTH, PASSWORD_RULE, passwordProblem } = require('../../utils/passwordPolicy');

test('new passwords need at least 8 characters', () => {
  assert.equal(MIN_PASSWORD_LENGTH, 8);
  for (const bad of ['', 'pass1', 'abc1234', undefined, null, 12345678]) assert.equal(passwordProblem(bad), PASSWORD_RULE);
  for (const good of ['password', 'password1', 'a much longer pass phrase']) assert.equal(passwordProblem(good), null);
});

test('the User model rejects a 7-character password', () => {
  const User = require('../../models/User');
  const err = new User({ name: 'T', email: 't@example.org', password: 'abc1234' }).validateSync();
  assert.equal(err?.errors?.password?.message, PASSWORD_RULE);
  assert.equal(new User({ name: 'T', email: 't@example.org', password: 'abcd1234' }).validateSync()?.errors?.password, undefined);
});
