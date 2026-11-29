'use strict';

const positive = (v) => Number(v) > 0;

function shippingDataIssue({ weight, dimensions, package: pkg, physicalProduct } = {}) {
  if (physicalProduct === false) return null;
  if (!positive(weight)) return 'Product weight is required (used for shipping rates and labels)';
  const d = dimensions || {};
  if (![d.length, d.width, d.height].every(positive)) return 'Product dimensions (length, width and height) are required';
  const p = pkg || {};
  if (![p.length, p.width, p.height].every(positive)) return 'The shipping package size (length, width and height) is required';
  if (!positive(p.emptyWeight)) return 'The empty package weight is required';
  return null;
}

const touchesShippingData = (payload) =>
  ['weight', 'dimensions', 'package', 'physicalProduct'].some((key) => payload[key] !== undefined);

module.exports = { shippingDataIssue, touchesShippingData };
