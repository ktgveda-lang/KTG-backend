'use strict';
const Order = require('@models/Order');
const Payment = require('@models/Payment');
const { releaseStock } = require('@lib/stock');
const { releaseCoupon } = require('@lib/coupons');

const EXPIRY_MINUTES = Number(process.env.UNPAID_ORDER_EXPIRY_MINUTES) || 45;
const ONLINE_METHODS = ['stripe'];

async function expireUnpaidOrders() {
  const cutoff = new Date(Date.now() - EXPIRY_MINUTES * 60 * 1000);
  const stale = await Order.find({
    paymentStatus: 'pending',
    orderStatus: 'placed',
    paymentMethod: { $in: ONLINE_METHODS },
    createdAt: { $lt: cutoff },
  }).limit(50);

  for (const order of stale) {
    const claimed = await Order.findOneAndUpdate(
      { _id: order._id, paymentStatus: 'pending', orderStatus: 'placed' },
      {
        $set: { orderStatus: 'cancelled', cancelledAt: new Date(), paymentStatus: 'failed' },
        $push: { statusHistory: { status: 'cancelled', note: 'Payment not completed in time' } },
      },
      { new: true },
    );
    if (!claimed) continue;
    await releaseStock(order.items);
    if (order.coupon) await releaseCoupon(order.coupon, order.user);
    await Payment.updateMany({ order: order._id, status: 'pending' }, { $set: { status: 'failed', failureReason: 'Order expired' } });
  }
  return stale.length;
}

function startOrderExpiry() {
  const run = () => expireUnpaidOrders().catch((e) => console.error('Order expiry failed:', e?.message || e));
  const timer = setInterval(run, 5 * 60 * 1000);
  timer.unref();
  run();
}

module.exports = { expireUnpaidOrders, startOrderExpiry };
