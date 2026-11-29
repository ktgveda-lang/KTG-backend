'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('module-alias/register');

const { stripOperators } = require('@middlewares/sanitize');
const { isEmail, passwordIssue } = require('@lib/validators');
const { normalizeMobile, isValidMobile, safeCsvCell } = require('@controllers/lead/leadHelpers');

test('stripOperators removes MongoDB $ and . injection keys recursively', () => {
  const payload = {
    email: 'user@example.com',
    password: { $ne: null },
    nested: { 'role.admin': true, safe: 'ok' },
    arr: [{ $gt: '' }, { name: 'tulsi' }],
  };
  stripOperators(payload);
  assert.deepEqual(payload, {
    email: 'user@example.com',
    password: {},
    nested: { safe: 'ok' },
    arr: [{}, { name: 'tulsi' }],
  });
});

test('validators enforce strong password and valid email rules', () => {
  assert.equal(isEmail('ktgveda@gmail.com'), true);
  assert.equal(isEmail('invalid-email'), false);

  assert.ok(passwordIssue('short'));
  assert.ok(passwordIssue('alllowercase1'));
  assert.ok(passwordIssue('ALLUPPERCASE1'));
  assert.ok(passwordIssue('NoDigitsHere'));
  assert.equal(passwordIssue('KTGveda@123'), null);
});

test('leadHelpers normalize Indian/international mobiles and neutralize CSV formulas', () => {
  assert.equal(normalizeMobile('+91 98765-43210'), '9876543210');
  assert.equal(normalizeMobile('09876543210'), '9876543210');
  assert.equal(isValidMobile('9876543210'), true);
  assert.equal(isValidMobile('12345'), false);

  assert.equal(safeCsvCell('=cmd|"/C calc"!A0'), '"\'=cmd|""/C calc""!A0"');
  assert.equal(safeCsvCell('+1234'), '"\'+1234"');
  assert.equal(safeCsvCell('-1234'), '"\'-1234"');
  assert.equal(safeCsvCell('@SUM(A1:A2)'), '"\'@SUM(A1:A2)"');
  assert.equal(safeCsvCell('Ashwagandha Churna'), '"Ashwagandha Churna"');
});

test('passport config requires JWT_SECRET and does not fall back to hardcoded secret', () => {
  const prev = process.env.JWT_SECRET;
  delete process.env.JWT_SECRET;
  delete require.cache[require.resolve('@config/passport')];
  assert.throws(() => require('@config/passport'), /JWT_SECRET/);
  process.env.JWT_SECRET = prev || 'test-secret-for-unit-tests';
  delete require.cache[require.resolve('@config/passport')];
});
