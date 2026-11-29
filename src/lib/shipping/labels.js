'use strict';
const Order = require('@models/Order');
const ShippingLabel = require('@models/ShippingLabel');
const usps = require('./usps');
const ups = require('./ups');
const parcelLib = require('./parcel');
const { PRICING } = require('./rates');
const uspsLabels = require('@services/usps/labels');
const payments = require('@services/usps/payments');
const uspsClient = require('@services/usps/client');
const upsLabels = require('@services/ups/labels');
const upsClient = require('@services/ups/client');
const log = require('@utils/paymentLog');
const notify = require('@lib/notify');

class LabelError extends Error {
  constructor(message, { status = 400, code = 'label_error', ambiguous = false } = {}) {
    super(message);
    this.name = 'LabelError';
    this.status = status;
    this.code = code;
    this.ambiguous = ambiguous;
  }
}

const digits = (v) => String(v ?? '').replace(/\D/g, '');
const splitName = (full = '') => {
  const [first, ...rest] = String(full).trim().split(/\s+/);
  return { firstName: first || 'Customer', lastName: rest.join(' ') || '-' };
};

function fromAddress(s = {}) {
  return {
    firm: s.warehouseName,
    firstName: undefined,
    line1: s.warehouseLine1,
    line2: s.warehouseLine2,
    city: s.warehouseCity || s.warehouseSuburb,
    state: s.warehouseState,
    zip: s.warehousePostcode,
    zip4: s.warehouseZip4,
    phone: s.warehousePhone,
    email: s.warehouseEmail,
  };
}

function blocker(order, settings) {
  if (!order) return 'Order not found';
  if (['cancelled', 'returned'].includes(order.orderStatus)) return `Cannot ship a ${order.orderStatus} order`;
  if (order.paymentStatus !== 'paid') return 'The order is not paid yet';
  if (!/^(us|usa|united states)$/i.test(String(order.address?.country || 'US').trim())) return 'Labels are only supported for US addresses';
  const from = fromAddress(settings);
  if (!from.line1 || !from.city || !from.state || digits(from.zip).length < 5) return 'Fill in the ship-from address in Admin → Settings first';
  if (digits(order.address?.pincode).length < 5) return 'The delivery ZIP code is missing';
  if (!order.address?.line1 || !order.address?.city || !order.address?.state) return 'The delivery address is incomplete';
  return null;
}

async function labelStatus() {
  const settings = await usps.shippingSettings();
  const uspsActive = await usps.isUspsActive();
  const upsActive = await ups.isUpsActive();
  const carrierMode = settings.carrierMode || 'usps';

  return {
    carrierMode,
    uspsActive,
    upsActive,
    activeCarrier: upsActive && !uspsActive ? 'ups' : uspsActive && !upsActive ? 'usps' : carrierMode,
    labelsConfigured: payments.isLabelConfigured(),
    missing: payments.missingLabelSettings(),
    upsConfigured: upsClient.isConfigured(),
    upsMissing: upsClient.isConfigured() ? [] : ['UPS_CLIENT_ID', 'UPS_CLIENT_SECRET', 'UPS_ACCOUNT_NUMBER'].filter((k) => !process.env[k]),
    shipFromReady: !blocker({ orderStatus: 'processing', paymentStatus: 'paid', address: { line1: 'x', city: 'x', state: 'XX', pincode: '00000' } }, settings),
    markShippedOnLabel: Boolean(carrierMode === 'ups' ? settings.upsMarkShippedOnLabel : settings.uspsMarkShippedOnLabel),
  };
}

async function createLabelForOrder(orderId, { adminId, weightOz, service, provider } = {}) {
  const order = await Order.findById(orderId);
  const settings = await usps.shippingSettings();
  const why = blocker(order, settings);
  if (why) throw new LabelError(why, { code: 'not_ready' });

  // Resolve which carrier to use
  let carrier = String(provider || '').toLowerCase();
  if (!carrier) {
    if (service && ups.SERVICES[service]) carrier = 'ups';
    else if (service && usps.SERVICES[service]) carrier = 'usps';
    else if (order.shippingQuote?.provider) carrier = order.shippingQuote.provider;
    else if ((await ups.isUpsActive()) && !(await usps.isUspsActive())) carrier = 'ups';
    else carrier = 'usps';
  }

  const q = order.shippingQuote || {};
  const fallback = parcelLib.bucketParcel({
    weightOz: Number(weightOz) || q.weightOz || 8,
    lengthIn: q.lengthIn || 12,
    widthIn: q.widthIn || 9,
    heightIn: q.heightIn || 2,
  });
  const parcel = { ...fallback, weightOz: Number(weightOz) > 0 ? Number(weightOz) : q.weightOz || fallback.weightOz };
  const name = splitName(order.address?.fullname || order.guest?.fullname);

  // -------------------------------------------------------------------------
  // UPS Label Purchase
  // -------------------------------------------------------------------------
  if (carrier === 'ups') {
    if (!(await ups.isUpsActive())) throw new LabelError('UPS is switched off or not configured', { code: 'ups_off' });
    if (!upsClient.isConfigured()) {
      const missing = ['UPS_CLIENT_ID', 'UPS_CLIENT_SECRET', 'UPS_ACCOUNT_NUMBER'].filter((k) => !process.env[k]);
      throw new LabelError(`UPS credentials not configured (missing: ${missing.join(', ')})`, { code: 'labels_not_configured', status: 409 });
    }

    const chosen = service || q.service || '03';
    if (!ups.SERVICES[chosen]) throw new LabelError(`Unknown UPS service: ${chosen}`, { code: 'bad_service' });

    let row;
    try {
      row = await ShippingLabel.create({
        order: order._id,
        kind: 'outbound',
        status: 'pending',
        provider: 'ups',
        service: chosen,
        weightOz: parcel.weightOz,
        createdBy: adminId,
      });
    } catch (error) {
      if (error.code === 11000) throw new LabelError('This order already has a label (or one is being created right now)', { status: 409, code: 'duplicate' });
      throw error;
    }

    try {
      const bought = await upsLabels.createLabel({
        from: fromAddress(settings),
        to: {
          ...name,
          line1: order.address.line1,
          line2: order.address.line2,
          city: order.address.city,
          state: order.address.state,
          zip: order.address.pincode,
          phone: order.address.phone,
        },
        weightOz: parcel.weightOz,
        lengthIn: parcel.lengthIn,
        widthIn: parcel.widthIn,
        heightIn: parcel.heightIn,
        serviceCode: chosen,
      });

      row.status = 'created';
      row.trackingNumber = bought.trackingNumber;
      row.postage = bought.postage;
      row.pdf = bought.pdf;
      row.pdfBytes = bought.pdf?.length || 0;
      row.uspsMeta = bought.meta;
      await row.save();

      const markShipped = Boolean(settings.upsMarkShippedOnLabel) && ['placed', 'processing'].includes(order.orderStatus);
      order.shipment = {
        provider: 'ups',
        service: chosen,
        trackingNumber: bought.trackingNumber,
        labelId: String(row._id),
        labelStatus: 'created',
        postagePaid: bought.postage,
        labelCreatedAt: new Date(),
        weightOz: parcel.weightOz,
      };
      order.tracking = {
        ...(order.tracking?.toObject?.() || order.tracking || {}),
        trackingNumber: bought.trackingNumber,
        partner: 'UPS',
        url: `https://www.ups.com/track?tracknum=${encodeURIComponent(bought.trackingNumber)}`,
      };
      order.timeline.push({
        kind: 'event',
        message: `UPS label created (${ups.SERVICES[chosen].name}, tracking ${bought.trackingNumber})`,
        authorName: 'Shipping',
      });
      if (markShipped) {
        order.orderStatus = 'shipped';
        order.statusHistory.push({ status: 'shipped', note: 'UPS label created' });
      }
      await order.save();
      if (markShipped) require('@lib/customerMail').shippingUpdate(order._id, 'shipped');
      if (markShipped) {
        notify.toUser(notify.userIdOf(order), {
          title: 'Order shipped',
          message: `Your order ${notify.orderRef(order)} is on its way via UPS.`,
          type: 'delivery',
          link: '/account/orders',
          data: notify.orderData(order),
          key: `ship:${order._id}:shipped`,
        });
      }
      return { label: row, order, markedShipped: markShipped, provider: 'ups' };
    } catch (error) {
      row.status = 'failed';
      row.error = String(error.message || error).slice(0, 300);
      row.ambiguous = Boolean(error.ambiguous);
      row.trackingNumber = undefined;
      await row.save().catch(() => {});
      log.warn('UPS label purchase failed', { orderId: String(order._id), code: error.code, status: error.status, ambiguous: row.ambiguous });
      if (row.ambiguous) {
        notify.toAdmins({
          title: 'UPS label needs checking',
          message: `UPS did not confirm the label for order ${notify.orderRef(order)}. Check your UPS account before buying another.`,
          type: 'system',
          link: notify.orderLink(order),
          data: notify.orderData(order),
          key: `label-ambiguous:${row._id}`,
        });
      }
      throw new LabelError(
        row.ambiguous
          ? `UPS did not confirm the label (${row.error}). Check your UPS account for a label on this order before trying again.`
          : `UPS refused the label: ${row.error}`,
        { status: row.ambiguous ? 502 : 422, code: error.code || 'ups_error', ambiguous: row.ambiguous },
      );
    }
  }

  // -------------------------------------------------------------------------
  // USPS Label Purchase
  // -------------------------------------------------------------------------
  if (!(await usps.isUspsActive())) throw new LabelError('USPS is switched off or not configured', { code: 'usps_off' });
  if (!payments.isLabelConfigured()) {
    throw new LabelError(`Label payment is not set up (missing ${payments.missingLabelSettings().join(', ')})`, { code: 'labels_not_configured', status: 409 });
  }

  const chosen = service || q.service || 'USPS_GROUND_ADVANTAGE';
  if (!PRICING[chosen]) throw new LabelError('Unknown USPS service', { code: 'bad_service' });

  let row;
  try {
    row = await ShippingLabel.create({
      order: order._id,
      kind: 'outbound',
      status: 'pending',
      provider: 'usps',
      service: chosen,
      weightOz: parcel.weightOz,
      createdBy: adminId,
    });
  } catch (error) {
    if (error.code === 11000) throw new LabelError('This order already has a label (or one is being created right now)', { status: 409, code: 'duplicate' });
    throw error;
  }

  try {
    const bought = await uspsLabels.createLabel({
      from: fromAddress(settings),
      to: {
        ...name,
        line1: order.address.line1,
        line2: order.address.line2,
        city: order.address.city,
        state: order.address.state,
        zip: order.address.pincode,
        phone: order.address.phone,
      },
      weightOz: parcel.weightOz,
      lengthIn: parcel.lengthIn,
      widthIn: parcel.widthIn,
      heightIn: parcel.heightIn,
      processingCategory: parcelLib.processingCategory(parcel),
      ...PRICING[chosen],
    });

    row.status = 'created';
    row.trackingNumber = bought.trackingNumber;
    row.postage = bought.postage;
    row.pdf = bought.pdf;
    row.pdfBytes = bought.pdf?.length || 0;
    row.uspsMeta = bought.meta;
    await row.save();

    const markShipped = Boolean(settings.uspsMarkShippedOnLabel) && ['placed', 'processing'].includes(order.orderStatus);
    order.shipment = {
      provider: 'usps',
      service: chosen,
      trackingNumber: bought.trackingNumber,
      labelId: String(row._id),
      labelStatus: 'created',
      postagePaid: bought.postage,
      labelCreatedAt: new Date(),
      weightOz: parcel.weightOz,
    };
    order.tracking = {
      ...(order.tracking?.toObject?.() || order.tracking || {}),
      trackingNumber: bought.trackingNumber,
      partner: 'USPS',
      url: `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(bought.trackingNumber)}`,
    };
    order.timeline.push({
      kind: 'event',
      message: `USPS label created (${usps.SERVICES[chosen].name}, tracking ${bought.trackingNumber})`,
      authorName: 'Shipping',
    });
    if (markShipped) {
      order.orderStatus = 'shipped';
      order.statusHistory.push({ status: 'shipped', note: 'USPS label created' });
    }
    await order.save();
    if (markShipped) require('@lib/customerMail').shippingUpdate(order._id, 'shipped');
    if (markShipped) {
      notify.toUser(notify.userIdOf(order), {
        title: 'Order shipped',
        message: `Your order ${notify.orderRef(order)} is on its way.`,
        type: 'delivery',
        link: '/account/orders',
        data: notify.orderData(order),
        key: `ship:${order._id}:shipped`,
      });
    }
    return { label: row, order, markedShipped: markShipped, provider: 'usps' };
  } catch (error) {
    row.status = 'failed';
    row.error = String(error.message || error).slice(0, 300);
    row.ambiguous = Boolean(error.ambiguous);
    row.trackingNumber = undefined;
    await row.save().catch(() => {});
    log.warn('label purchase failed', { orderId: String(order._id), code: error.code, status: error.status, ambiguous: row.ambiguous });
    if (row.ambiguous) {
      notify.toAdmins({
        title: 'Label needs checking',
        message: `USPS did not confirm the label for order ${notify.orderRef(order)}. Check your USPS account before buying another.`,
        type: 'system',
        link: notify.orderLink(order),
        data: notify.orderData(order),
        key: `label-ambiguous:${row._id}`,
      });
    }
    if (error instanceof uspsClient.UspsError || error.ambiguous !== undefined) {
      throw new LabelError(
        row.ambiguous
          ? `USPS did not confirm the label (${row.error}). Check your USPS account for a label on this order before trying again.`
          : `USPS refused the label: ${row.error}`,
        { status: row.ambiguous ? 502 : 422, code: error.code || 'usps_error', ambiguous: row.ambiguous },
      );
    }
    throw error;
  }
}

async function voidLabelForOrder(orderId) {
  const row = await ShippingLabel.findOne({ order: orderId, kind: 'outbound', status: 'created' });
  if (!row) throw new LabelError('There is no active label on this order', { status: 404, code: 'no_label' });
  const order = await Order.findById(orderId);
  const isUps = row.provider === 'ups';
  const carrierName = isUps ? 'UPS' : 'USPS';

  if (order && ['shipped', 'out_for_delivery', 'delivered'].includes(order.orderStatus) && order.tracking?.statusCategory && order.tracking.statusCategory !== 'pre_shipment') {
    throw new LabelError(`${carrierName} has already scanned this package, so the label can no longer be cancelled`, { status: 409, code: 'already_in_transit' });
  }

  if (isUps) {
    try {
      await upsLabels.cancelLabel(row.trackingNumber);
    } catch (error) {
      throw new LabelError(`UPS could not cancel the label: ${error.message}`, {
        status: error.status >= 400 && error.status < 500 ? 422 : 502,
        code: error.code || 'ups_error',
      });
    }
  } else {
    try {
      await uspsLabels.cancelLabel(row.trackingNumber);
    } catch (error) {
      throw new LabelError(`USPS could not cancel the label: ${error.message}`, {
        status: error.status >= 400 && error.status < 500 ? 422 : 502,
        code: error.code || 'usps_error',
      });
    }
  }

  row.status = 'voided';
  row.voidedAt = new Date();
  await row.save();
  if (order) {
    order.shipment = { ...(order.shipment?.toObject?.() || {}), labelStatus: 'voided' };
    order.tracking = { ...(order.tracking?.toObject?.() || {}), trackingNumber: undefined, status: undefined, statusCategory: undefined, events: [] };
    order.timeline.push({ kind: 'event', message: `${carrierName} label voided (tracking ${row.trackingNumber})`, authorName: 'Shipping' });
    await order.save();
  }
  return row;
}

const getLabelPdf = (orderId, kind = 'outbound') => ShippingLabel.findOne({ order: orderId, kind, status: 'created' }).select('+pdf');

module.exports = { LabelError, blocker, fromAddress, labelStatus, createLabelForOrder, voidLabelForOrder, getLabelPdf };
