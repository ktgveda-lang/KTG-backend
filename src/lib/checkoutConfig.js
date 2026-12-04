'use strict';
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const Settings = require('@models/Settings');
const { COUNTRIES } = require('./countries');

const FREE_SHIPPING_THRESHOLD = 0;
const TAX_RATE = process.env.TAX_RATE !== undefined ? Number(process.env.TAX_RATE) : 0;

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

function totalsWithShipping({ subtotal, discount = 0, shipping = 0 }) {
  const discounted = Math.max(round2(subtotal) - round2(discount), 0);
  const tax = round2(discounted * TAX_RATE);
  return { shipping: round2(shipping), tax, total: round2(discounted + shipping + tax) };
}

async function getPaymentConfig() {
  try {
    const envPath = path.resolve(__dirname, '../../.env');
    if (fs.existsSync(envPath)) {
      const parsed = dotenv.parse(fs.readFileSync(envPath));
      if (parsed.PAYPAL_CLIENT_ID) process.env.PAYPAL_CLIENT_ID = parsed.PAYPAL_CLIENT_ID;
      if (parsed.PAYPAL_CLIENT_SECRET) process.env.PAYPAL_CLIENT_SECRET = parsed.PAYPAL_CLIENT_SECRET;
      if (parsed.PAYPAL_MODE) process.env.PAYPAL_MODE = parsed.PAYPAL_MODE;
      if (parsed.PAYPAL_ENABLED) process.env.PAYPAL_ENABLED = parsed.PAYPAL_ENABLED;
    }
  } catch (_) {}

  const settings = await Settings.findOne({ _key: 'app_settings' }).lean();
  const payment = settings?.payment || {};
  const methods = [];

  if (payment.stripeEnabled && process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PUBLISHABLE_KEY) {
    methods.push({ id: 'stripe', orderMethod: 'stripe', label: 'Credit / Debit Card', description: 'Visa, Mastercard, Amex & more — secured by Stripe' });
  }

  const paypalClientId = process.env.PAYPAL_CLIENT_ID || payment.paypalClientId;
  const paypalSecret = process.env.PAYPAL_CLIENT_SECRET || payment.paypalClientSecret;
  const paypalMode = process.env.PAYPAL_MODE || payment.paypalMode || 'sandbox';
  const isPaypalEnabled = payment.paypalEnabled !== undefined ? Boolean(payment.paypalEnabled) : (process.env.PAYPAL_ENABLED === 'true');
  if (isPaypalEnabled && paypalClientId && paypalSecret) {
    methods.push({
      id: 'paypal',
      orderMethod: 'paypal',
      label: 'PayPal',
      description: 'Pay with PayPal balance, Pay Later, Venmo, or Card',
      clientId: paypalClientId,
      mode: paypalMode,
    });
  }

  const razorpayKeyId = process.env.RAZORPAY_KEY_ID || payment.razorpayKeyId || '';
  const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET || payment.razorpayKeySecret || '';
  const isRazorpayEnabled =
    payment.razorpayEnabled !== undefined
      ? Boolean(payment.razorpayEnabled)
      : Boolean(razorpayKeyId && razorpayKeySecret);

  if (isRazorpayEnabled && razorpayKeyId && razorpayKeySecret) {
    methods.push({
      id: 'razorpay',
      orderMethod: 'razorpay',
      label: 'Razorpay (UPI / Card / NetBanking / Wallet)',
      description: 'Pay securely in INR via UPI, Credit/Debit Card, NetBanking, or Wallets',
      clientId: razorpayKeyId,
    });
  }

  if (payment.codEnabled !== false) {
    methods.push({
      id: 'COD',
      orderMethod: 'COD',
      label: 'Cash on Delivery (COD)',
      description: 'Pay in cash when your order arrives at your doorstep',
    });
  }

  return {
    methods,
    razorpayKeyId: isRazorpayEnabled && razorpayKeySecret ? razorpayKeyId : '',
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || '',
    paypalClientId: isPaypalEnabled && paypalSecret ? paypalClientId : '',
    paypalMode,
    minimumOrderAmount: Number(payment.minimumOrderAmount) || 0,
    currency: (settings?.general?.currency?.code || 'INR').toUpperCase(),
  };
}

async function getShippingCountries() {
  const settings = await Settings.findOne({ _key: 'app_settings' }).lean();
  const shipping = settings?.shipping || {};
  let codes = (Array.isArray(shipping.shipToCountries) ? shipping.shipToCountries : [])
    .map((c) => String(c).toUpperCase())
    .filter((c) => COUNTRIES[c]);
  if (!codes.length) codes = Object.keys(COUNTRIES);
  const preferred = String(shipping.defaultCountry || '').toUpperCase();
  return { codes, defaultCountry: codes.includes(preferred) ? preferred : codes[0] };
}

module.exports = {
  totalsWithShipping,
  getShippingCountries, getPaymentConfig, TAX_RATE, FREE_SHIPPING_THRESHOLD, round2 };
