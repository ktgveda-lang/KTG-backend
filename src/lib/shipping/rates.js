'use strict';
const cache = require('./cache');
const parcelLib = require('./parcel');
const { SERVICES, optionId } = require('./usps');
const ups = require('./ups');
const prices = require('@services/usps/prices');
const upsPrices = require('@services/ups/prices');
const log = require('@utils/paymentLog');

const CACHE_SECONDS = 15 * 60;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const PRICING = {
  USPS_GROUND_ADVANTAGE: { mailClass: 'USPS_GROUND_ADVANTAGE', rateIndicator: 'SP' },
  PRIORITY_MAIL: { mailClass: 'PRIORITY_MAIL', rateIndicator: 'SP' },
  PRIORITY_MAIL_EXPRESS: { mailClass: 'PRIORITY_MAIL_EXPRESS', rateIndicator: 'PA' },
};

async function getUspsOptions({ parcel, originZip, destZip, subtotal, settings = {}, freeShippingAbove = 0 }) {
  const bucket = parcelLib.bucketParcel(parcel);
  const category = parcelLib.processingCategory(bucket);
  const wanted = (settings.uspsServices?.length ? settings.uspsServices : ['USPS_GROUND_ADVANTAGE']).filter((s) => PRICING[s]);

  const settled = await Promise.allSettled(
    wanted.map((service) => {
      const key = `usps:rate:${service}:${originZip}:${destZip}:${bucket.weightOz}:${bucket.lengthIn}x${bucket.widthIn}x${bucket.heightIn}:${category}:${process.env.USPS_PRICE_TYPE || 'RETAIL'}`;
      return cache.remember(key, CACHE_SECONDS, () =>
        prices.baseRate({ originZip, destZip, weightLb: bucket.weightLb, lengthIn: bucket.lengthIn, widthIn: bucket.widthIn, heightIn: bucket.heightIn, processingCategory: category, ...PRICING[service] }),
      );
    }),
  );

  const markup = Number(settings.uspsMarkupPercent) || 0;
  const handling = Number(settings.uspsHandlingFee) || 0;

  const options = [];
  settled.forEach((r, i) => {
    const service = wanted[i];
    if (r.status !== 'fulfilled') {
      log.warn('usps rate unavailable', { service, code: r.reason?.code, status: r.reason?.status });
      return;
    }
    const base = r.value.price;
    options.push({
      id: optionId(service),
      service,
      name: SERVICES[service].name,
      eta: SERVICES[service].eta,
      base,
      regularPrice: round2(base * (1 + markup / 100) + handling),
    });
  });

  options.sort((a, b) => a.regularPrice - b.regularPrice);
  options.forEach((o, i) => {
    const free = i === 0 && freeShippingAbove > 0 && subtotal >= freeShippingAbove;
    o.price = free ? 0 : o.regularPrice;
    o.isFree = free;
  });
  return { options, bucket };
}

async function getUpsOptions({ parcel, originZip, destZip, subtotal, settings = {}, freeShippingAbove = 0 }) {
  const bucket = parcelLib.bucketParcel(parcel);
  const wanted = (settings.upsServices?.length ? settings.upsServices : ['03', '02', '01']).filter((s) => ups.SERVICES[s]);

  const settled = await Promise.allSettled(
    wanted.map((serviceCode) => {
      const key = `ups:rate:${serviceCode}:${originZip}:${destZip}:${bucket.weightOz}:${bucket.lengthIn}x${bucket.widthIn}x${bucket.heightIn}`;
      return cache.remember(key, CACHE_SECONDS, () =>
        upsPrices.getRate({
          originZip,
          destZip,
          weightLb: bucket.weightLb,
          lengthIn: bucket.lengthIn,
          widthIn: bucket.widthIn,
          heightIn: bucket.heightIn,
          serviceCode,
        }),
      );
    }),
  );

  const markup = Number(settings.upsMarkupPercent) || 0;
  const handling = Number(settings.upsHandlingFee) || 0;

  const options = [];
  settled.forEach((r, i) => {
    const serviceCode = wanted[i];
    if (r.status !== 'fulfilled') {
      log.warn('ups rate unavailable', { serviceCode, code: r.reason?.code, status: r.reason?.status });
      return;
    }
    const base = r.value.price;
    options.push({
      id: ups.optionId(serviceCode),
      service: serviceCode,
      provider: 'ups',
      name: ups.SERVICES[serviceCode].name,
      eta: ups.SERVICES[serviceCode].eta,
      base,
      regularPrice: round2(base * (1 + markup / 100) + handling),
    });
  });

  options.sort((a, b) => a.regularPrice - b.regularPrice);
  options.forEach((o, i) => {
    const free = i === 0 && freeShippingAbove > 0 && subtotal >= freeShippingAbove;
    o.price = free ? 0 : o.regularPrice;
    o.isFree = free;
  });
  return { options, bucket };
}

module.exports = { getUspsOptions, getUpsOptions, PRICING };
