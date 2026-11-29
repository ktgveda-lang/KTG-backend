'use strict';
const Order = require('@models/Order');
const ShippingLabel = require('@models/ShippingLabel');
const usps = require('./usps');
const parcelLib = require('./parcel');
const { PRICING } = require('./rates');
const { LabelError, fromAddress } = require('./labels');
const uspsLabels = require('@services/usps/labels');
const payments = require('@services/usps/payments');
const uspsTracking = require('@services/usps/tracking');
const { sendReturnLabelEmail } = require('@services/emailService');
const log = require('@utils/paymentLog');
const notify = require('@lib/notify');
const customerMail = require('@lib/customerMail');

const RETURN_WINDOW_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

const digits = (v) => String(v ?? '').replace(/\D/g, '');
const splitName = (full = '') => {
  const [first, ...rest] = String(full).trim().split(/\s+/);
  return { firstName: first || 'Customer', lastName: rest.join(' ') || '-' };
};

const deliveredOn = (order) => order.deliveredAt || [...(order.statusHistory || [])].reverse().find((h) => h.status === 'delivered')?.timestamp || null;

function returnBlocker(order, settings = {}) {
  if (!order) return 'Order not found';
  if (!order.returnRequest?.requested) return 'The customer has not requested a return';
  if (order.returnRequest.status !== 'approved') return 'Approve the return request first';
  const delivered = deliveredOn(order);
  if (delivered && Date.now() - new Date(delivered).getTime() > RETURN_WINDOW_DAYS * DAY) return `The ${RETURN_WINDOW_DAYS}-day return window has passed`;
  if (order.returnShipment?.trackingNumber) return 'A return label already exists for this order';
  if (!/^(us|usa|united states)$/i.test(String(order.address?.country || 'US').trim())) return 'Return labels are only supported for US addresses';
  const to = fromAddress(settings);
  if (!to.line1 || !to.city || !to.state || digits(to.zip).length < 5) return 'Fill in the ship-from / return address in Admin → Settings first';
  if (digits(order.address?.pincode).length < 5 || !order.address?.line1) return 'The customer address is incomplete';
  return null;
}

async function createReturnLabelForOrder(orderId, { adminId } = {}) {
  const order = await Order.findById(orderId).populate('user', 'fullname email');
  const settings = await usps.shippingSettings();
  const why = returnBlocker(order, settings);
  if (why) throw new LabelError(why, { code: 'not_ready' });
  if (!(await usps.isUspsActive())) throw new LabelError('USPS is switched off or not configured', { code: 'usps_off' });
  if (!payments.isLabelConfigured()) throw new LabelError(`Label payment is not set up (missing ${payments.missingLabelSettings().join(', ')})`, { code: 'labels_not_configured', status: 409 });

  const service = 'USPS_GROUND_ADVANTAGE';
  const q = order.shippingQuote || {};
  const b = parcelLib.bucketParcel({ weightOz: q.weightOz || 8, lengthIn: q.lengthIn || 12, widthIn: q.widthIn || 9, heightIn: q.heightIn || 2 });
  const parcel = { ...b, weightOz: q.weightOz || b.weightOz };

  let row;
  try {
    row = await ShippingLabel.create({ order: order._id, kind: 'return', status: 'pending', service, weightOz: parcel.weightOz, createdBy: adminId });
  } catch (error) {
    if (error.code === 11000) throw new LabelError('A return label already exists (or is being created right now)', { status: 409, code: 'duplicate' });
    throw error;
  }

  try {
    const bought = await uspsLabels.createReturnLabel({
      from: { ...splitName(order.address.fullname), line1: order.address.line1, line2: order.address.line2, city: order.address.city, state: order.address.state, zip: order.address.pincode, phone: order.address.phone },
      to: fromAddress(settings),
      weightOz: parcel.weightOz,
      lengthIn: parcel.lengthIn,
      widthIn: parcel.widthIn,
      heightIn: parcel.heightIn,
      processingCategory: parcelLib.processingCategory(parcel),
      ...PRICING[service],
    });

    const payer = settings.uspsReturnLabelPayer === 'customer' ? 'customer' : 'store';
    row.status = 'created';
    row.trackingNumber = bought.trackingNumber;
    row.postage = bought.postage;
    row.pdf = bought.pdf;
    row.pdfBytes = bought.pdf?.length || 0;
    row.uspsMeta = bought.meta;
    await row.save();

    order.returnShipment = { trackingNumber: bought.trackingNumber, labelId: String(row._id), postage: bought.postage, payer, deductFromRefund: payer === 'customer' ? bought.postage || 0 : 0, createdAt: new Date() };
    order.timeline.push({ kind: 'event', message: `Return label created (tracking ${bought.trackingNumber}, paid by ${payer})`, authorName: 'Shipping' });
    await order.save();

    notify.toUser(notify.userIdOf(order), { title: 'Return label ready', message: `Your prepaid return label for order ${notify.orderRef(order)} was emailed to you.`, type: 'return', link: '/account/orders', data: notify.orderData(order), key: `return-label:${order._id}` });
    try {
      await sendReturnLabelEmail({ order, pdf: bought.pdf });
      order.returnShipment.emailedAt = new Date();
      await order.save();
    } catch (e) {
      log.warn('return label email failed', { orderId: String(order._id), error: e.message });
    }
    return { label: row, order };
  } catch (error) {
    row.status = 'failed';
    row.error = String(error.message || error).slice(0, 300);
    row.ambiguous = Boolean(error.ambiguous);
    await row.save().catch(() => {});
    if (row.ambiguous) notify.toAdmins({ title: 'Return label needs checking', message: `USPS did not confirm the return label for order ${notify.orderRef(order)}. Check your USPS account before trying again.`, type: 'return', link: notify.orderLink(order), data: notify.orderData(order), key: `return-label-ambiguous:${row._id}` });
    log.warn('return label failed', { orderId: String(order._id), code: error.code, status: error.status, ambiguous: row.ambiguous });
    throw new LabelError(
      row.ambiguous ? `USPS did not confirm the return label (${row.error}). Check your USPS account before trying again.` : `USPS refused the return label: ${row.error}`,
      { status: row.ambiguous ? 502 : 422, code: error.code || 'usps_error', ambiguous: row.ambiguous },
    );
  }
}

async function applyReturnTracking(order, data) {
  const was = order.returnShipment.statusCategory;
  order.returnShipment.status = data.status;
  order.returnShipment.statusCategory = data.category;
  order.returnShipment.lastCheckedAt = new Date();
  const arrived = data.category === 'DELIVERED' && was !== 'DELIVERED';
  if (arrived) order.timeline.push({ kind: 'event', message: 'Return package delivered back to the warehouse — inspect it, then refund', authorName: 'USPS tracking' });
  await order.save();
  if (arrived) customerMail.returnReceived(order._id);
  if (arrived) customerMail.adminReturnArrived(order._id);
  if (arrived) notify.toAdmins({ title: 'Return package arrived', message: `The return for order ${notify.orderRef(order)} is back at the warehouse. Inspect it, then refund.`, type: 'return', link: notify.orderLink(order), data: notify.orderData(order), key: `return-back:${order._id}` });
  return arrived;
}

async function refreshReturnTracking(order) {
  const number = order.returnShipment?.trackingNumber;
  if (!number || order.returnShipment.statusCategory === 'DELIVERED') return order.returnShipment;
  try {
    if (!(await usps.isUspsActive())) return order.returnShipment;
    await applyReturnTracking(order, await uspsTracking.getTracking(number));
  } catch (error) {
    log.warn('return tracking refresh failed', { orderId: String(order._id), error: error.code || error.message });
  }
  return order.returnShipment;
}

module.exports = { RETURN_WINDOW_DAYS, returnBlocker, createReturnLabelForOrder, applyReturnTracking, refreshReturnTracking };
