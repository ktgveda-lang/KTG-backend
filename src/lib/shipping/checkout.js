'use strict';
const usps = require('./usps');
const ups = require('./ups');
const parcelLib = require('./parcel');
const quoteToken = require('./quoteToken');
const { getUspsOptions, getUpsOptions } = require('./rates');
const { FREE_SHIPPING_THRESHOLD } = require('../checkoutConfig');
const log = require('@utils/paymentLog');

const digits = (v) => String(v ?? '').replace(/\D/g, '');
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

async function resolveShipping({ items, parcelLines, subtotal, address = {}, methodId, quote, strict = false }) {
  const destZip = digits(address.zip ?? address.pincode).slice(0, 5);
  const isUs = String(address.country || 'US').toUpperCase() === 'US';
  const settings = await usps.shippingSettings();
  const originZip = digits(settings.warehousePostcode).slice(0, 5);

  const uspsActive = await usps.isUspsActive();
  const upsActive = await ups.isUpsActive();

  const tareOz = upsActive && !uspsActive ? (settings.upsTareOz ?? settings.uspsTareOz) : settings.uspsTareOz;
  const parcel = parcelLib.buildParcel(parcelLines || [], { tareOz });

  const none = (error) => ({ source: 'none', methods: [], method: null, parcel, error });
  const needAddress = () => none(strict ? 'Enter your delivery address to choose a shipping method' : null);
  const unavailable = () => none('Shipping rates are unavailable right now. Please try again in a moment.');

  const uspsId = String(methodId || '').startsWith('usps_');
  const upsId = String(methodId || '').startsWith('ups_');

  if (strict && destZip.length === 5) {
    if (uspsId) {
      const price = quoteToken.verify(quote, { methodId, destZip, items });
      const service = usps.serviceOfOptionId(methodId);
      if (price !== null && service) {
        const method = { id: methodId, name: usps.SERVICES[service].name, eta: usps.SERVICES[service].eta, price: round2(price), isFree: price === 0 };
        return { source: 'usps', provider: 'usps', methods: [method], method, parcel, error: null, service };
      }
    } else if (upsId) {
      const price = quoteToken.verify(quote, { methodId, destZip, items });
      const service = ups.serviceOfOptionId(methodId);
      if (price !== null && service) {
        const method = { id: methodId, name: ups.SERVICES[service].name, eta: ups.SERVICES[service].eta, price: round2(price), isFree: price === 0 };
        return { source: 'ups', provider: 'ups', methods: [method], method, parcel, error: null, service };
      }
    }
  }

  if (!isUs || destZip.length !== 5) return needAddress();
  if (!/^\d{5}$/.test(originZip) || (!uspsActive && !upsActive)) return unavailable();

  try {
    const fetchers = [];
    if (uspsActive) {
      fetchers.push(
        getUspsOptions({ parcel, originZip, destZip, subtotal, settings, freeShippingAbove: FREE_SHIPPING_THRESHOLD })
          .then((r) => r.options)
          .catch((err) => {
            log.warn('usps rates failed in checkout', { code: err.code, status: err.status });
            return [];
          }),
      );
    }
    if (upsActive) {
      fetchers.push(
        getUpsOptions({ parcel, originZip, destZip, subtotal, settings, freeShippingAbove: FREE_SHIPPING_THRESHOLD })
          .then((r) => r.options)
          .catch((err) => {
            log.warn('ups rates failed in checkout', { code: err.code, status: err.status });
            return [];
          }),
      );
    }

    const results = await Promise.all(fetchers);
    const combined = results.flat();
    if (!combined.length) return unavailable();

    // If both carriers provided rates and order qualifies for free shipping,
    // ensure only the cheapest option overall is free
    if (uspsActive && upsActive && FREE_SHIPPING_THRESHOLD > 0 && subtotal >= FREE_SHIPPING_THRESHOLD) {
      combined.sort((a, b) => a.regularPrice - b.regularPrice);
      combined.forEach((o, i) => {
        const free = i === 0;
        o.price = free ? 0 : o.regularPrice;
        o.isFree = free;
      });
    }

    const methods = combined.map((o) => ({
      id: o.id,
      name: o.name,
      eta: o.eta,
      regularPrice: o.regularPrice,
      price: o.price,
      isFree: o.isFree,
      token: quoteToken.sign({ methodId: o.id, price: o.price, destZip, items }),
    }));

    const method = methods.find((m) => m.id === methodId) || (strict ? null : methods[0]);
    const isMethodUps = method && String(method.id).startsWith('ups_');
    const source = isMethodUps ? 'ups' : 'usps';
    const service = method ? (isMethodUps ? ups.serviceOfOptionId(method.id) : usps.serviceOfOptionId(method.id)) : undefined;

    return {
      source,
      provider: source,
      methods,
      method,
      parcel,
      service,
      error: method ? null : 'That shipping option is no longer available. Please choose another.',
    };
  } catch (error) {
    log.warn('shipping rates failed', { code: error.code, status: error.status });
    return unavailable();
  }
}

module.exports = { resolveShipping };
