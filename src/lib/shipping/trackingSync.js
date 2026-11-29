'use strict';
const cache = require('./cache');
const usps = require('./usps');
const uspsTracking = require('@services/usps/tracking');
const log = require('@utils/paymentLog');
const notify = require('@lib/notify');
const customerMail = require('@lib/customerMail');
const { sendShippingUpdateEmail } = require('@services/emailService');

const CACHE_SECONDS = 10 * 60;

const EMAIL_STAGES = new Set(['shipped', 'out_for_delivery', 'delivered']);

async function applyTrackingData(order, data, { source = 'USPS tracking' } = {}) {
  const wasException = order.tracking.statusCategory === 'EXCEPTION';
  order.tracking.status = data.status;
  order.tracking.statusCategory = data.category;
  order.tracking.estimatedDelivery = data.estimatedDelivery || undefined;
  order.tracking.events = data.events;
  order.tracking.lastCheckedAt = new Date();

  const next = uspsTracking.nextOrderStatus(order.orderStatus, data.category);
  if (next) {
    order.orderStatus = next;
    order.statusHistory.push({ status: next, note: `${source}: ${data.status}` });
    order.timeline.push({ kind: 'event', message: `Order marked as ${next} from USPS tracking (${data.status})`, authorName: source });
    if (next === 'delivered') order.deliveredAt = new Date();
  }
  await order.save();
  if (next && EMAIL_STAGES.has(next)) {
    const copy = { shipped: ['Order shipped', 'is on its way'], out_for_delivery: ['Out for delivery', 'is out for delivery today'], delivered: ['Order delivered', 'was delivered'] }[next];
    notify.toUser(notify.userIdOf(order), { title: copy[0], message: `Your order ${notify.orderRef(order)} ${copy[1]}.`, type: 'delivery', link: '/account/orders', data: notify.orderData(order), key: `ship:${order._id}:${next}` });
  }
  if (data.category === 'EXCEPTION' && !wasException) {
    customerMail.adminDeliveryProblem(order._id, data.status);
    notify.toAdmins({ title: 'Delivery problem', message: `USPS reports a problem with order ${notify.orderRef(order)}: ${data.status}`, type: 'delivery', link: notify.orderLink(order), data: notify.orderData(order), key: `exception:${order._id}:${data.status}` });
  }
  if (next && EMAIL_STAGES.has(next)) {
    try {
      if (!order.populated('user') && order.user) await order.populate('user', 'fullname email');
      await sendShippingUpdateEmail({ order, stage: next });
    } catch (error) {
      log.warn('shipping email failed', { orderId: String(order._id), error: error.message });
    }
  }
  return next || null;
}

async function refreshOrderTracking(order) {
  const number = order.tracking?.trackingNumber;
  if (!number) return order.tracking;
  const isUsps = /usps/i.test(order.tracking.partner || '') || usps.looksLikeUspsTracking(number);
  if (!isUsps) return order.tracking;

  try {
    if (!(await usps.isUspsActive())) return order.tracking;
    const data = await cache.remember(`usps:track:${number}`, CACHE_SECONDS, () => uspsTracking.getTracking(number));

    await applyTrackingData(order, data);
  } catch (error) {
    log.warn('tracking refresh failed', { orderId: String(order._id), error: error.code || error.message });
  }
  return order.tracking;
}

module.exports = { refreshOrderTracking, applyTrackingData };
