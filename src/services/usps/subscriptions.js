'use strict';
const client = require('./client');
const endpoints = require('./endpoints');

const isAvailable = () => Boolean(endpoints.trackingSubscriptions && process.env.USPS_WEBHOOK_SECRET && process.env.PUBLIC_API_URL);

const listenerUrl = () => `${String(process.env.PUBLIC_API_URL || '').replace(/\/+$/, '')}/shipping/usps/webhook/${process.env.USPS_WEBHOOK_SECRET}`;

async function subscribe(trackingNumber) {
  if (!isAvailable()) return { subscribed: false, reason: 'not_configured' };
  const body = await client.post(endpoints.trackingSubscriptions, { trackingNumber, listenerURL: listenerUrl(), adminNotificationEmail: process.env.USPS_ADMIN_EMAIL || undefined }, { noRetry: true });
  return { subscribed: true, body };
}

module.exports = { isAvailable, listenerUrl, subscribe };
