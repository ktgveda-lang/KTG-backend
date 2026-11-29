'use strict';
const client = require('./client');
const endpoints = require('./endpoints');
const payments = require('./payments');
const { parseMultipart } = require('./multipart');

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
const zip5 = (z) => String(z || '').replace(/\D/g, '').slice(0, 5);
const zip4 = (z) => String(z || '').replace(/\D/g, '').slice(5, 9) || undefined;

const party = (a) =>
  clean({
    firstName: a.firstName,
    lastName: a.lastName,
    firm: a.firm,
    streetAddress: a.line1,
    secondaryAddress: a.line2,
    city: a.city,
    state: a.state,
    ZIPCode: zip5(a.zip),
    ZIPPlus4: a.zip4 || zip4(a.zip),
    phone: String(a.phone || '').replace(/\D/g, '').slice(-10) || undefined,
    email: a.email,
  });

async function createLabel({ path = endpoints.label, returnLabel = false, from, to, weightOz, lengthIn, widthIn, heightIn, mailClass, rateIndicator, processingCategory, mailingDate, imageType = 'PDF', labelType = '4X6LABEL' }) {
  const token = await payments.getPaymentToken();
  const body = {
    imageInfo: { imageType, labelType, receiptOption: 'NONE', suppressPostage: false, returnLabel },
    toAddress: party(to),
    fromAddress: party(from),
    packageDescription: clean({
      mailClass,
      rateIndicator,
      weightUOM: 'lb',
      weight: Math.round((weightOz / 16) * 100) / 100,
      dimensionsUOM: 'in',
      length: lengthIn,
      width: widthIn,
      height: heightIn,
      processingCategory,
      destinationEntryFacilityType: 'NONE',
      mailingDate: mailingDate || new Date().toISOString().slice(0, 10),
    }),
  };

  let res;
  try {
    res = await client.request('POST', path, { body, headers: { 'X-Payment-Authorization-Token': token }, noRetry: true, raw: true });
  } catch (error) {
    error.ambiguous = !(error.status >= 400 && error.status < 500) && error.code !== 'circuit_open' && error.code !== 'rate_limited' && error.code !== 'not_configured';
    throw error;
  }

  const parts = parseMultipart(res.buffer, res.contentType);
  const json = parts.find((p) => /json/i.test(p.contentType) || /label(Metadata)?/i.test(p.name) && !/pdf/i.test(p.contentType));
  let meta = {};
  try {
    meta = json ? JSON.parse(json.body.toString('utf8')) : {};
  } catch {
    meta = {};
  }
  const pdfPart = parts.find((p) => /pdf/i.test(p.contentType) || /^%PDF/.test(p.body.slice(0, 4).toString()));
  const trackingNumber = meta.trackingNumber || meta.labelMetadata?.trackingNumber;
  if (!trackingNumber) {
    const e = new client.UspsError('USPS answered without a tracking number', { code: 'label_incomplete' });
    e.ambiguous = true;
    throw e;
  }
  return {
    trackingNumber: String(trackingNumber),
    postage: Number(meta.postage ?? meta.labelMetadata?.postage) || undefined,
    pdf: pdfPart?.body || null,
    meta,
  };
}

async function cancelLabel(trackingNumber) {
  const token = await payments.getPaymentToken();
  return client.del(`${endpoints.label}/${encodeURIComponent(trackingNumber)}`, { headers: { 'X-Payment-Authorization-Token': token }, noRetry: true });
}

const createReturnLabel = (args) => createLabel({ ...args, path: endpoints.returnLabel, returnLabel: true });

module.exports = { createReturnLabel, createLabel, cancelLabel, party };
