'use strict';
const Settings = require('@models/Settings');
const client = require('@services/ups/client');

const SERVICES = {
  '03': { name: 'UPS Ground', eta: '1–5 business days' },
  '12': { name: 'UPS 3 Day Select', eta: '3 business days' },
  '02': { name: 'UPS 2nd Day Air', eta: '2 business days' },
  '01': { name: 'UPS Next Day Air', eta: '1 business day' },
  '13': { name: 'UPS Next Day Air Saver', eta: '1 business day' },
};

const optionId = (serviceCode) => `ups_${String(serviceCode).toLowerCase()}`;
const serviceOfOptionId = (id) => {
  const match = String(id || '').match(/^ups_([0-9a-z]+)$/i);
  return match && SERVICES[match[1]] ? match[1] : null;
};

const shippingSettings = async () => (await Settings.findOne({ _key: 'app_settings' }).select('shipping').lean())?.shipping || {};

async function isUpsActive() {
  if (!client.isConfigured()) return false;
  const s = await shippingSettings();
  if (s.carrierMode === 'usps') return false;
  return Boolean(s.upsEnabled !== false && (s.upsEnabled || s.carrierMode === 'ups' || s.carrierMode === 'both'));
}

const looksLikeUpsTracking = (n) => {
  const v = String(n || '').trim();
  return /^1Z[A-Z0-9]{16}$/i.test(v) || /^\d{9,12}$/.test(v);
};

function upsSettingsIssue(shipping = {}) {
  if (shipping.upsServices !== undefined) {
    const list = Array.isArray(shipping.upsServices) ? shipping.upsServices : [];
    if (list.some((s) => !(s in SERVICES))) return 'Unknown UPS service selected';
    if (shipping.upsEnabled === true && list.length === 0) return 'Choose at least one UPS service to offer';
  }
  if (shipping.upsReturnLabelPayer !== undefined && !['store', 'customer'].includes(shipping.upsReturnLabelPayer)) {
    return 'Choose who pays for return labels';
  }
  for (const [key, label, max] of [
    ['upsHandlingFee', 'Handling fee', 1000],
    ['upsMarkupPercent', 'Markup', 500],
    ['upsTareOz', 'Packaging weight', 1000],
  ]) {
    if (shipping[key] === undefined || shipping[key] === '') continue;
    const n = Number(shipping[key]);
    if (!Number.isFinite(n) || n < 0 || n > max) return `${label} must be between 0 and ${max}`;
  }
  return null;
}

module.exports = {
  SERVICES,
  optionId,
  serviceOfOptionId,
  shippingSettings,
  isUpsActive,
  looksLikeUpsTracking,
  upsSettingsIssue,
};
