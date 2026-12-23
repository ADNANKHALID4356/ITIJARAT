// Logs must never contain emails, phone numbers, tokens or passwords.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { redact, redactString } = require('../../utils/logRedaction');

test('masks personal data and secrets in text', () => {
  assert.equal(redactString('sent to ali.khan@example.org'), 'sent to a***@example.org');
  assert.equal(redactString('call 03001234567'), 'call ***67');
  assert.equal(redactString('call 0300-1234567'), 'call ***67');
  assert.equal(redactString('tel +44 7700 900123'), 'tel ***23');
  assert.equal(redactString('token eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEyMzQ1Njc4In0.abcdefghijklmnop'), 'token [jwt]');
  assert.equal(redactString('Authorization: Bearer abc.def-123'), 'Authorization: Bearer [token]');
});

test('leaves ordinary values alone', () => {
  for (const keep of ['ORD-MXYHB35N1249341C', 'product-1793731510369-z6kkfpqbg-300w.avif', '6b18d53176b0ce0e338fa174', 'PKR 24,200', 'took 1793819057356ms', '2026-12-22T10:00:00.000Z']) {
    assert.equal(redactString(keep), keep);
  }
});

test('masks by key inside objects, errors and cycles', () => {
  const out = redact({ email: 'ali@example.org', phone: '03001234567', password: 'x', resetToken: 'y', otp: '1', address: { city: 'Lahore' }, shippingInfo: { street: '2 Road', city: 'Karachi' }, total: 5000 });
  assert.equal(out.email, 'a***@example.org');
  assert.equal(out.phone, '***67');
  assert.equal(out.password, '[redacted]');
  assert.equal(out.resetToken, '[redacted]');
  assert.equal(out.otp, '[redacted]');
  assert.equal(out.address, '[address]');
  assert.equal(out.shippingInfo.street, '[address]');
  assert.equal(out.shippingInfo.city, 'Karachi');
  assert.equal(out.total, 5000);

  const err = redact(new Error('User bob@x.com not found'));
  assert.ok(err instanceof Error);
  assert.equal(err.message, 'User b***@x.com not found');
  assert.ok(!err.stack.includes('bob@'));

  const loop = { a: 1 };
  loop.self = loop;
  assert.equal(redact(loop).self, '[circular]');
});
