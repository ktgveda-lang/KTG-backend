'use strict';
const client = require('./client');
const endpoints = require('./endpoints');

const priceType = () => (String(process.env.USPS_PRICE_TYPE || 'RETAIL').toUpperCase() === 'COMMERCIAL' ? 'COMMERCIAL' : 'RETAIL');

async function baseRate({ originZip, destZip, weightLb, lengthIn, widthIn, heightIn, mailClass, rateIndicator, processingCategory }) {
  const body = await client.post(endpoints.baseRates, {
    originZIPCode: String(originZip).slice(0, 5),
    destinationZIPCode: String(destZip).slice(0, 5),
    weight: weightLb,
    length: lengthIn,
    width: widthIn,
    height: heightIn,
    mailClass,
    processingCategory,
    destinationEntryFacilityType: 'NONE',
    rateIndicator,
    priceType: priceType(),
    mailingDate: new Date().toISOString().slice(0, 10),
  });
  const price = Number(body?.totalBasePrice ?? body?.rates?.[0]?.price);
  if (!Number.isFinite(price) || price <= 0) throw Object.assign(new Error('USPS did not return a price'), { name: 'UspsError', code: 'no_price', retryable: false });
  return { price, rates: body.rates || [] };
}

module.exports = { baseRate };
