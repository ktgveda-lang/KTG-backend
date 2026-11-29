'use strict';
const client = require('./client');
const endpoints = require('./endpoints');
const payments = require('./payments');
const { parseMultipart } = require('./multipart');
const { party } = require('./labels');

async function createScanForm({ from, trackingNumbers }) {
  const token = await payments.getPaymentToken();
  const res = await client.request('POST', endpoints.scanForm, {
    body: { form: 'SHIPPING_SCAN_FORM', fromAddress: party(from), trackingNumbers, imageType: 'PDF' },
    headers: { 'X-Payment-Authorization-Token': token },
    noRetry: true,
    raw: true,
  });
  const parts = parseMultipart(res.buffer, res.contentType);
  const pdf = parts.find((p) => /pdf/i.test(p.contentType))?.body || null;
  let meta = {};
  try {
    const j = parts.find((p) => /json/i.test(p.contentType));
    meta = j ? JSON.parse(j.body.toString('utf8')) : {};
  } catch {
    meta = {};
  }
  return { pdf, meta, confirmation: meta.scanFormId || meta.manifestNumber || meta.formNumber || '' };
}

module.exports = { createScanForm };
