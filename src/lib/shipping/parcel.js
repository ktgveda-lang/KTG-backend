'use strict';

const OZ_PER = { oz: 1, lb: 16, kg: 35.274, g: 0.035274 };
const IN_PER = { in: 1, cm: 1 / 2.54 };

const DEFAULT_WEIGHT_OZ = 8;
const DEFAULT_DIMS_IN = [12, 9, 2];

const toOz = (value, unit) => (Number(value) > 0 ? Number(value) * (OZ_PER[unit] || OZ_PER.kg) : 0);
const toIn = (value, unit) => (Number(value) > 0 ? Number(value) * (IN_PER[unit] || IN_PER.cm) : 0);
const round2 = (n) => Math.round(n * 100) / 100;

function buildParcel(lines, { tareOz = 0 } = {}) {
  let productOz = 0;
  let packagingOz = 0;
  let length = 0;
  let width = 0;
  let stackedHeight = 0;
  let packageHeight = 0;
  let usedDefaults = false;

  for (const line of lines) {
    const qty = Math.max(Number(line.quantity) || 1, 1);
    let oz = toOz(line.weight, line.weightUnit);
    if (!oz) {
      oz = DEFAULT_WEIGHT_OZ;
      usedDefaults = true;
    }
    productOz += oz * qty;

    const pkg = line.package || {};
    packagingOz = Math.max(packagingOz, toOz(pkg.emptyWeight, pkg.weightUnit || 'kg'));

    const d = line.dimensions || {};
    const pl = toIn(d.length, 'cm');
    const pw = toIn(d.width, 'cm');
    const ph = toIn(d.height, 'cm');
    if (!pl || !pw || !ph) usedDefaults = true;
    const [dl, dw, dh] = DEFAULT_DIMS_IN;
    length = Math.max(length, pl || dl, toIn(pkg.length, pkg.dimensionUnit || 'cm'));
    width = Math.max(width, pw || dw, toIn(pkg.width, pkg.dimensionUnit || 'cm'));
    stackedHeight += (ph || dh) * qty;
    packageHeight = Math.max(packageHeight, toIn(pkg.height, pkg.dimensionUnit || 'cm'));
  }

  const dims = [length, width, Math.max(stackedHeight, packageHeight)].sort((a, b) => b - a);
  return {
    weightOz: round2(productOz + packagingOz + Math.max(Number(tareOz) || 0, 0)),
    lengthIn: round2(dims[0]),
    widthIn: round2(dims[1]),
    heightIn: round2(dims[2]),
    usedDefaults,
  };
}

function bucketParcel(parcel) {
  const oz = parcel.weightOz;
  const bucketOz = oz <= 16 ? Math.max(Math.ceil(oz / 4) * 4, 4) : Math.ceil(oz / 16) * 16;
  return {
    weightOz: bucketOz,
    weightLb: round2(bucketOz / 16),
    lengthIn: Math.max(Math.ceil(parcel.lengthIn), 1),
    widthIn: Math.max(Math.ceil(parcel.widthIn), 1),
    heightIn: Math.max(Math.ceil(parcel.heightIn), 1),
  };
}

const processingCategory = (b) =>
  b.lengthIn > 27 || b.widthIn > 17 || b.heightIn > 17 || b.weightLb > 25 ? 'NON_MACHINABLE' : 'MACHINABLE';

module.exports = { buildParcel, bucketParcel, processingCategory, toOz, toIn };
