'use strict';
const client = require('./client');
const endpoints = require('./endpoints');

const REFRESH_AFTER_MS = 6 * 60 * 60 * 1000;
let cached = null;
let inflight = null;

const env = () => ({
  crid: process.env.USPS_CRID,
  masterMid: process.env.USPS_MASTER_MID,
  labelMid: process.env.USPS_LABEL_MID,
  manifestMid: process.env.USPS_MANIFEST_MID,
  account: process.env.USPS_EPS_ACCOUNT,
});

const isLabelConfigured = () => {
  const e = env();
  return Boolean(e.crid && e.labelMid && e.account);
};

const missingLabelSettings = () => {
  const e = env();
  return [['USPS_CRID', e.crid], ['USPS_LABEL_MID', e.labelMid], ['USPS_EPS_ACCOUNT', e.account]].filter(([, v]) => !v).map(([k]) => k);
};

async function fetchToken() {
  const e = env();
  const role = (roleName, mid) => ({ roleName, CRID: e.crid, MID: mid, ...(e.manifestMid ? { manifestMID: e.manifestMid } : {}), accountType: 'EPS', accountNumber: e.account });
  const body = await client.post(endpoints.paymentAuthorization, { roles: [role('PAYER', e.masterMid || e.labelMid), role('LABEL_OWNER', e.labelMid)] });
  const value = body?.paymentAuthorizationToken;
  if (!value) throw Object.assign(new client.UspsError('USPS did not return a payment authorization', { code: 'payment_auth_failed' }));
  cached = { value, at: Date.now() };
  return value;
}

async function getPaymentToken({ force = false } = {}) {
  if (!isLabelConfigured()) throw new client.UspsError(`Label payment is not configured (missing ${missingLabelSettings().join(', ')})`, { code: 'labels_not_configured' });
  if (!force && cached && Date.now() - cached.at < REFRESH_AFTER_MS) return cached.value;
  if (!inflight) inflight = fetchToken().finally(() => (inflight = null));
  return inflight;
}

const _reset = () => {
  cached = null;
  inflight = null;
};

module.exports = { isLabelConfigured, missingLabelSettings, getPaymentToken, _reset };
