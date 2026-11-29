'use strict';
const Settings = require('@models/Settings');
const client = require('@services/usps/client');

const SERVICES = {
  USPS_GROUND_ADVANTAGE: { name: 'USPS Ground Advantage', eta: '2–5 business days' },
  PRIORITY_MAIL: { name: 'USPS Priority Mail', eta: '1–3 business days' },
  PRIORITY_MAIL_EXPRESS: { name: 'USPS Priority Mail Express', eta: '1–2 days' },
};

const optionId = (service) => `usps_${String(service).toLowerCase().replace(/^usps_/, '')}`;
const serviceOfOptionId = (id) => Object.keys(SERVICES).find((s) => optionId(s) === id);

const shippingSettings = async () => (await Settings.findOne({ _key: 'app_settings' }).select('shipping').lean())?.shipping || {};

async function isUspsActive() {
  if (!client.isConfigured()) return false;
  const s = await shippingSettings();
  if (s.carrierMode === 'ups') return false;
  return Boolean(s.uspsEnabled !== false && (s.uspsEnabled || s.carrierMode === 'usps' || s.carrierMode === 'both'));
}

const looksLikeUspsTracking = (n) => {
  const v = String(n || '').replace(/\s/g, '');
  return /^9\d{19,21}$/.test(v) || /^[A-Z]{2}\d{9}US$/i.test(v);
};

function uspsSettingsIssue(shipping = {}) {
  if (shipping.uspsServices !== undefined) {
    const list = Array.isArray(shipping.uspsServices) ? shipping.uspsServices : [];
    if (list.some((s) => !(s in SERVICES))) return 'Unknown USPS service selected';
    if (shipping.uspsEnabled === true && list.length === 0) return 'Choose at least one USPS service to offer';
  }
  if (shipping.uspsReturnLabelPayer !== undefined && !['store', 'customer'].includes(shipping.uspsReturnLabelPayer)) return 'Choose who pays for return labels';
  for (const [key, label, max] of [['uspsHandlingFee', 'Handling fee', 1000], ['uspsMarkupPercent', 'Markup', 500], ['uspsTareOz', 'Packaging weight', 1000]]) {
    if (shipping[key] === undefined || shipping[key] === '') continue;
    const n = Number(shipping[key]);
    if (!Number.isFinite(n) || n < 0 || n > max) return `${label} must be between 0 and ${max}`;
  }
  return null;
}

module.exports = { SERVICES, optionId, serviceOfOptionId, shippingSettings, isUspsActive, looksLikeUspsTracking, uspsSettingsIssue };
