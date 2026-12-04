'use strict';
const crypto = require('crypto');
const Settings = require('@models/Settings');

async function getRazorpayCredentials() {
  const settings = await Settings.findOne({ _key: 'app_settings' }).lean();
  const payment = settings?.payment || {};
  const keyId = process.env.RAZORPAY_KEY_ID || payment.razorpayKeyId || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET || payment.razorpayKeySecret || '';
  const enabled =
    payment.razorpayEnabled !== undefined
      ? Boolean(payment.razorpayEnabled)
      : Boolean(keyId && keySecret);

  return { enabled, keyId, keySecret };
}

async function createRazorpayOrder({ amountInPaise, currency = 'INR', receipt, notes = {} }) {
  const { enabled, keyId, keySecret } = await getRazorpayCredentials();
  if (!enabled || !keyId || !keySecret) {
    throw new Error('Razorpay is not configured on the server');
  }

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: Math.round(amountInPaise),
      currency: String(currency || 'INR').toUpperCase(),
      receipt: String(receipt || '').slice(0, 40),
      notes,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.description || 'Failed to create Razorpay order');
  }

  return { order: data, keyId };
}

async function verifyRazorpaySignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
  const { keySecret } = await getRazorpayCredentials();
  if (!keySecret) return false;

  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(String(razorpaySignature || ''), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

module.exports = {
  getRazorpayCredentials,
  createRazorpayOrder,
  verifyRazorpaySignature,
};
