'use strict';
const Order = require('@models/Order');
const usps = require('./usps');
const { refreshOrderTracking } = require('./trackingSync');
const { refreshReturnTracking } = require('./returns');
const log = require('@utils/paymentLog');

const EVERY_MS = 30 * 60 * 1000;
const PER_RUN = 20;
const STALE_MS = 2 * 60 * 60 * 1000;
const LIVE = ['processing', 'shipped', 'out_for_delivery'];

async function pollOnce() {
  if (!(await usps.isUspsActive())) return 0;
  const orders = await Order.find({
    orderStatus: { $in: LIVE },
    'tracking.trackingNumber': { $exists: true, $ne: '' },
    $or: [{ 'tracking.lastCheckedAt': { $exists: false } }, { 'tracking.lastCheckedAt': { $lt: new Date(Date.now() - STALE_MS) } }],
  })
    .sort({ 'tracking.lastCheckedAt': 1 })
    .limit(PER_RUN);

  let done = 0;
  for (const order of orders) {
    const before = order.tracking?.lastCheckedAt?.getTime?.() || 0;
    await refreshOrderTracking(order);
    if ((order.tracking?.lastCheckedAt?.getTime?.() || 0) !== before) done += 1;
    else if (!(await usps.isUspsActive())) break;
  }
  const coming = await Order.find({
    'returnShipment.trackingNumber': { $exists: true, $ne: '' },
    'returnShipment.statusCategory': { $ne: 'DELIVERED' },
    $or: [{ 'returnShipment.lastCheckedAt': { $exists: false } }, { 'returnShipment.lastCheckedAt': { $lt: new Date(Date.now() - STALE_MS) } }],
  }).limit(5);
  for (const order of coming) {
    await refreshReturnTracking(order);
    done += 1;
  }
  if (done) log.info('tracking poll', { checked: done });
  return done;
}

let timer = null;
function startTrackingPoller() {
  if (timer || process.env.USPS_POLL === 'off' || process.env.NODE_ENV === 'test') return;
  timer = setInterval(() => pollOnce().catch((e) => log.warn('tracking poll failed', { error: e.message })), EVERY_MS);
  timer.unref?.();
}

module.exports = { pollOnce, startTrackingPoller };
