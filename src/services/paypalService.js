'use strict';
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const Settings = require('@models/Settings');
const log = require('@utils/paymentLog');

let tokenCache = {
  token: null,
  expiresAt: 0,
  keyHash: null,
};

const getCredentials = async () => {
  try {
    const envPath = path.resolve(__dirname, '../../.env');
    if (fs.existsSync(envPath)) {
      const parsed = dotenv.parse(fs.readFileSync(envPath));
      if (parsed.PAYPAL_CLIENT_ID) process.env.PAYPAL_CLIENT_ID = parsed.PAYPAL_CLIENT_ID;
      if (parsed.PAYPAL_CLIENT_SECRET) process.env.PAYPAL_CLIENT_SECRET = parsed.PAYPAL_CLIENT_SECRET;
      if (parsed.PAYPAL_MODE) process.env.PAYPAL_MODE = parsed.PAYPAL_MODE;
      if (parsed.PAYPAL_WEBHOOK_ID) process.env.PAYPAL_WEBHOOK_ID = parsed.PAYPAL_WEBHOOK_ID;
    }
  } catch (_) {}

  const settings = await Settings.findOne({ _key: 'app_settings' }).lean();
  const payment = settings?.payment || {};

  const clientId = process.env.PAYPAL_CLIENT_ID || payment.paypalClientId || '';
  const clientSecret = process.env.PAYPAL_CLIENT_SECRET || payment.paypalClientSecret || '';
  const mode = process.env.PAYPAL_MODE || payment.paypalMode || 'sandbox';
  const webhookId = process.env.PAYPAL_WEBHOOK_ID || payment.paypalWebhookId || '';

  if (!clientId || !clientSecret) {
    throw new Error('PayPal credentials are missing. Please configure PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in backend .env.');
  }

  const baseURL = mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

  return { clientId, clientSecret, mode, webhookId, baseURL };
};

const getAccessToken = async () => {
  const creds = await getCredentials();
  const now = Date.now();
  const keyHash = `${creds.mode}:${creds.clientId}:${creds.clientSecret}`;

  if (tokenCache.token && tokenCache.keyHash === keyHash && tokenCache.expiresAt > now + 60 * 1000) {
    return { token: tokenCache.token, baseURL: creds.baseURL, creds };
  }

  const authString = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64');

  const res = await fetch(`${creds.baseURL}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authString}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errorText = await res.text();
    log.error('paypal auth failed', { status: res.status, errorText });
    throw new Error(`PayPal authentication failed (${res.status}): ${errorText}`);
  }

  const data = await res.json();
  const expiresInMs = (Number(data.expires_in) || 3600) * 1000;

  tokenCache = {
    token: data.access_token,
    expiresAt: now + expiresInMs,
    keyHash,
  };

  return { token: data.access_token, baseURL: creds.baseURL, creds };
};

const paypalRequest = async (path, options = {}) => {
  const { token, baseURL, creds } = await getAccessToken();
  const url = `${baseURL}${path}`;

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  const res = await fetch(url, {
    ...options,
    headers,
    signal: AbortSignal.timeout(options.timeout || 20000),
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }

  if (!res.ok) {
    log.error('paypal api error', { path, status: res.status, json });
    const err = new Error(json.message || json.error_description || `PayPal error (${res.status})`);
    err.status = res.status;
    err.details = json.details || json;
    throw err;
  }

  return { data: json, creds };
};

module.exports = {
  getCredentials,

  createOrder: async ({ orderId, orderNumber, amount, currency = 'USD', customId, address, email: _email, user }) => {
    const val = Number(amount);
    if (!Number.isFinite(val) || val <= 0) {
      throw new Error('Order amount must be a positive number');
    }

    const addr = address || {};
    let shippingAddr = null;
    if (addr.line1 && addr.line1.trim()) {
      let countryCode = (addr.country || 'US').trim().toUpperCase();
      if (countryCode.length !== 2) countryCode = 'US';
      shippingAddr = {
        address_line_1: addr.line1.trim().slice(0, 300),
        admin_area_2: (addr.city || '').trim().slice(0, 120),
        admin_area_1: (addr.state || '').trim().slice(0, 300),
        postal_code: (addr.pincode || '').trim().slice(0, 60),
        country_code: countryCode,
      };
      if (addr.line2 && addr.line2.trim()) {
        shippingAddr.address_line_2 = addr.line2.trim().slice(0, 300);
      }
    }

    const unit = {
      reference_id: String(orderId),
      custom_id: String(customId || orderId),
      invoice_id: orderNumber ? String(orderNumber) : undefined,
      description: `JR Security Cameras - Order #${orderNumber || orderId}`,
      amount: {
        currency_code: String(currency).toUpperCase(),
        value: val.toFixed(2),
      },
    };

    if (shippingAddr) {
      unit.shipping = {
        name: {
          full_name: (addr.fullname || user?.fullname || 'Customer').trim().slice(0, 300),
        },
        address: shippingAddr,
      };
    }

    const payload = {
      intent: 'CAPTURE',
      purchase_units: [unit],
      application_context: {
        brand_name: 'JR Security Cameras',
        landing_page: 'NO_PREFERENCE',
        user_action: 'PAY_NOW',
        shipping_preference: shippingAddr ? 'SET_PROVIDED_ADDRESS' : 'GET_FROM_FILE',
      },
    };

    const idempotencyKey = `order_${orderId}_${Date.now()}`;
    const { data } = await paypalRequest('/v2/checkout/orders', {
      method: 'POST',
      headers: {
        'PayPal-Request-Id': idempotencyKey,
      },
      body: JSON.stringify(payload),
    });

    return data;
  },

  getOrder: async (paypalOrderId) => {
    if (!paypalOrderId) throw new Error('paypalOrderId is required');
    const { data } = await paypalRequest(`/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`, {
      method: 'GET',
    });
    return data;
  },

  captureOrder: async (paypalOrderId) => {
    if (!paypalOrderId) throw new Error('paypalOrderId is required');
    const idempotencyKey = `capture_${paypalOrderId}`;

    const { data } = await paypalRequest(`/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
      method: 'POST',
      headers: {
        'PayPal-Request-Id': idempotencyKey,
      },
      body: JSON.stringify({}),
    });

    const purchaseUnit = data.purchase_units?.[0] || {};
    const capture = purchaseUnit.payments?.captures?.[0] || {};

    return {
      orderId: data.id,
      status: data.status,
      captureId: capture.id || null,
      captureStatus: capture.status || null,
      amount: capture.amount ? Number(capture.amount.value) : null,
      currency: capture.amount?.currency_code || 'USD',
      payer: data.payer || null,
      raw: data,
    };
  },

  verifyWebhookSignature: async ({ headers, body, rawBody, webhookId }) => {
    const creds = await getCredentials();
    const targetWebhookId = webhookId || creds.webhookId;

    if (!targetWebhookId) {
      log.warn('paypal webhook verification skipped: no webhookId configured');
      return { verified: false, reason: 'PAYPAL_WEBHOOK_ID_MISSING' };
    }

    const verificationPayload = {
      auth_algo: headers['paypal-auth-algo'] || headers['PAYPAL-AUTH-ALGO'],
      cert_url: headers['paypal-cert-url'] || headers['PAYPAL-CERT-URL'],
      transmission_id: headers['paypal-transmission-id'] || headers['PAYPAL-TRANSMISSION-ID'],
      transmission_sig: headers['paypal-transmission-sig'] || headers['PAYPAL-TRANSMISSION-SIG'],
      transmission_time: headers['paypal-transmission-time'] || headers['PAYPAL-TRANSMISSION-TIME'],
      webhook_id: targetWebhookId,
      webhook_event: typeof body === 'object' ? body : JSON.parse(rawBody || '{}'),
    };

    try {
      const { data } = await paypalRequest('/v1/notifications/verify-webhook-signature', {
        method: 'POST',
        body: JSON.stringify(verificationPayload),
      });

      const isSuccess = data?.verification_status === 'SUCCESS';
      return { verified: isSuccess, raw: data };
    } catch (error) {
      log.error('paypal webhook signature verification failed', { error: error.message });
      return { verified: false, error: error.message };
    }
  },

  refundCapture: async ({ captureId, amount, currency = 'USD', reason, noteToPayer }) => {
    if (!captureId) throw new Error('captureId is required to refund PayPal payment');

    const payload = {};
    if (amount !== undefined && amount !== null) {
      const val = Number(amount);
      if (!Number.isFinite(val) || val <= 0) throw new Error('Refund amount must be positive');
      payload.amount = {
        value: val.toFixed(2),
        currency_code: String(currency).toUpperCase(),
      };
    }
    if (reason) payload.invoice_id = String(reason).slice(0, 120);
    if (noteToPayer) payload.note_to_payer = String(noteToPayer).slice(0, 255);

    const idempotencyKey = `refund_${captureId}_${Date.now()}`;
    const { data } = await paypalRequest(`/v2/payments/captures/${encodeURIComponent(captureId)}/refund`, {
      method: 'POST',
      headers: {
        'PayPal-Request-Id': idempotencyKey,
      },
      body: JSON.stringify(payload),
    });

    return {
      refundId: data.id,
      status: data.status,
      amount: data.amount ? Number(data.amount.value) : null,
      currency: data.amount?.currency_code || 'USD',
      raw: data,
    };
  },
};

