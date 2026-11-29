'use strict';
const crypto = require('crypto');

const TTL_MS = 30 * 60 * 1000;

const secret = () => process.env.SHIPPING_QUOTE_SECRET || process.env.JWT_SECRET || 'dev-shipping-quote-secret';
const b64 = (v) => Buffer.from(v).toString('base64url');
const mac = (payload) => crypto.createHmac('sha256', secret()).update(payload).digest('base64url');

const cartHash = (items, destZip) =>
  crypto
    .createHash('sha1')
    .update(JSON.stringify([[...items].map((i) => [String(i.product), i.variant?.color || '', i.variant?.label || '', i.quantity]).sort(), String(destZip).slice(0, 5)]))
    .digest('hex')
    .slice(0, 16);

function sign({ methodId, price, destZip, items }) {
  const payload = b64(JSON.stringify({ m: methodId, p: price, z: String(destZip).slice(0, 5), c: cartHash(items, destZip), e: Date.now() + TTL_MS }));
  return `${payload}.${mac(payload)}`;
}

function verify(token, { methodId, destZip, items }) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, signature] = token.split('.');
  const expected = mac(payload);
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.e < Date.now() || data.m !== methodId || data.z !== String(destZip).slice(0, 5) || data.c !== cartHash(items, destZip)) return null;
    return Number.isFinite(data.p) && data.p >= 0 ? data.p : null;
  } catch (_) {
    return null;
  }
}

module.exports = { sign, verify, cartHash };
