'use strict';
const Payment = require('@models/Payment');
const Order = require('@models/Order');
const log = require('@utils/paymentLog');
const notify = require('./notify');
const customerMail = require('./customerMail');

const toCents = (amount) => Math.round((Number(amount) || 0) * 100);

const PAYABLE_FROM = ['pending', 'processing', 'failed'];

const chargeIdOf = (intent) =>
  typeof intent.latest_charge === 'string' ? intent.latest_charge : intent.latest_charge?.id || null;

const mismatchReason = (intent, payment, order) => {
  const metaOrder = intent.metadata?.orderId;
  if (metaOrder && String(metaOrder) !== String(payment.order)) return 'order mismatch';
  if (String(intent.currency).toLowerCase() !== String(payment.currency).toLowerCase()) return 'currency mismatch';
  const received = intent.amount_received ?? intent.amount;
  if (received !== toCents(payment.amount)) return 'amount mismatch';
  if (order && toCents(order.totalAmount) !== received) return 'order total changed';
  if (order && order.orderStatus === 'cancelled') return 'order was cancelled';
  return null;
};

const settleSucceeded = async (payment, intent) => {
  const order = await Order.findById(payment.order);
  const reason = mismatchReason(intent, payment, order);

  if (reason) {
    await Payment.updateOne(
      { _id: payment._id, status: { $in: PAYABLE_FROM } },
      { $set: { status: 'review', failureReason: `Paid but ${reason} - review in Stripe`, gatewayChargeId: chargeIdOf(intent) } },
    );
    log.error('payment rejected', { paymentId: String(payment._id), orderId: String(payment.order), intentId: intent.id, reason });
    customerMail.adminPaymentReview(payment.order, reason);
    notify.toAdmins({ title: 'Payment needs review', message: `Order ${notify.orderRef(order)}: money arrived but ${reason}. Check it in Stripe.`, type: 'payment', link: notify.orderLink(order), data: notify.orderData(order), key: `pay-review:${payment._id}` });
    return { outcome: 'rejected', reason, firstTime: false };
  }

  const won = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: PAYABLE_FROM } },
    { $set: { status: 'success', gatewayChargeId: chargeIdOf(intent), failureReason: null } },
    { new: true },
  );

  await Order.updateOne(
    { _id: payment.order, paymentStatus: { $in: ['pending', 'failed'] } },
    { $set: { paymentStatus: 'paid', paymentId: intent.id } },
  );
  await Order.updateOne(
    { _id: payment.order, paymentStatus: 'paid', orderStatus: 'placed' },
    { $set: { orderStatus: 'processing' } },
  );

  if (won && order) {
    customerMail.paymentReceived(order._id, { amount: payment.amount, method: payment.method, paymentId: String(payment._id) });
    notify.toUser(notify.userIdOf(order), { title: 'Payment received', message: `We received your payment for order ${notify.orderRef(order)}. Thank you!`, type: 'payment', link: '/account/orders', data: notify.orderData(order), key: `pay-ok:${payment._id}` });
  }
  return { outcome: won ? 'paid' : 'already_paid', firstTime: Boolean(won) };
};

const settleFailed = async (payment, intent) => {
  const message = String(intent.last_payment_error?.message || 'Payment failed').slice(0, 200);
  const won = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: ['pending', 'processing'] } },
    { $set: { status: 'failed', failureReason: message } },
    { new: true },
  );
  if (won) {
    await Order.updateOne({ _id: payment.order, paymentStatus: 'pending' }, { $set: { paymentStatus: 'failed' } });
    notify.later(async () => {
      const order = await Order.findById(payment.order).select('user orderNumber').lean();
      if (!order) return;
      customerMail.paymentFailed(order._id, { reason: message, paymentId: String(payment._id) });
      customerMail.adminPaymentFailed(order._id, message, String(payment._id));
      notify.toUser(notify.userIdOf(order), { title: 'Payment failed', message: `Your payment for order ${notify.orderRef(order)} didn't go through. Please try again with another card.`, type: 'payment', link: '/account/orders', data: notify.orderData(order), key: `pay-fail:${payment._id}:${intent.id}` });
      notify.toAdmins({ title: 'Payment failed', message: `Payment for order ${notify.orderRef(order)} failed: ${message}`, type: 'payment', link: notify.orderLink(order), data: notify.orderData(order), key: `pay-fail-admin:${payment._id}:${intent.id}` });
    });
  }
  return { outcome: won ? 'failed' : 'ignored' };
};

const settleProcessing = async (payment) => {
  const won = await Payment.findOneAndUpdate({ _id: payment._id, status: 'pending' }, { $set: { status: 'processing' } }, { new: true });
  return { outcome: won ? 'processing' : 'ignored' };
};

const settleCanceled = async (payment) => {
  const won = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: ['pending', 'processing'] } },
    { $set: { status: 'canceled' } },
    { new: true },
  );
  return { outcome: won ? 'canceled' : 'ignored' };
};

const settleRefunded = async (payment, charge) => {
  const refundedCents = Number(charge.amount_refunded) || 0;
  const fullCents = toCents(payment.amount);
  const full = refundedCents >= fullCents;

  const won = await Payment.findOneAndUpdate(
    { _id: payment._id, refundedCents: { $lt: refundedCents } },
    { $set: { refundedCents, status: full ? 'refunded' : 'partially_refunded' } },
    { new: true },
  );
  if (!won) return { outcome: 'ignored' };

  const plain = (r) => (typeof r.toObject === 'function' ? r.toObject() : { ...r });
  let explained = 0;
  const refunds = (won.refunds || []).map(plain).map((r) => {
    if (r.status === 'failed') return r;
    const cents = toCents(r.amount);
    if (r.status === 'processed') {
      explained += cents;
      return r;
    }
    if (explained + cents <= refundedCents) {
      explained += cents;
      return { ...r, status: 'processed', refundedAt: new Date() };
    }
    return r;
  });
  if (explained < refundedCents) {
    refunds.push({ amount: (refundedCents - explained) / 100, reason: 'Refunded in Stripe', status: 'processed', refundedAt: new Date() });
  }
  await Payment.updateOne(
    { _id: payment._id },
    { $set: { refunds, reservedCents: Math.max(won.reservedCents || 0, refundedCents) } },
  );

  if (full) {
    await Order.updateOne({ _id: payment.order, paymentStatus: { $in: ['pending', 'paid'] } }, { $set: { paymentStatus: 'refunded' } });
  }
  notify.later(async () => {
    const order = await Order.findById(payment.order).select('user orderNumber').lean();
    if (!order) return;
    const amount = `$${(refundedCents / 100).toFixed(2)}`;
    customerMail.refundIssued(order._id, { amount: refundedCents / 100, full });
    customerMail.adminRefund(order._id, refundedCents / 100, full);
    notify.toUser(notify.userIdOf(order), { title: full ? 'Refund issued' : 'Partial refund issued', message: `${amount} for order ${notify.orderRef(order)} is on its way back to your card.`, type: 'payment', link: '/account/orders', data: notify.orderData(order), key: `refund:${payment._id}:${refundedCents}` });
    notify.toAdmins({ title: 'Refund processed', message: `${amount} refunded on order ${notify.orderRef(order)}.`, type: 'payment', link: notify.orderLink(order), data: notify.orderData(order), key: `refund-admin:${payment._id}:${refundedCents}` });
  });
  return { outcome: full ? 'refunded' : 'partially_refunded' };
};

const settleDispute = async (payment, dispute) => {
  if (dispute.status === 'won') {
    const won = await Payment.findOneAndUpdate({ _id: payment._id, status: 'disputed' }, { $set: { status: 'success' } }, { new: true });
    if (won) await Order.updateOne({ _id: payment.order, paymentStatus: 'disputed' }, { $set: { paymentStatus: 'paid' } });
    return { outcome: won ? 'dispute_won' : 'ignored' };
  }
  const won = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: ['success', 'partially_refunded'] } },
    { $set: { status: 'disputed', failureReason: `Dispute ${dispute.id}: ${dispute.reason || 'unknown'}` } },
    { new: true },
  );
  if (won) {
    await Order.updateOne({ _id: payment.order, paymentStatus: { $in: ['paid', 'pending'] } }, { $set: { paymentStatus: 'disputed' } });
    customerMail.adminDispute(payment.order, dispute.reason);
    notify.toAdmins({ title: 'Payment dispute opened', message: `A customer disputed a payment (${dispute.reason || 'reason unknown'}). Respond in Stripe before the deadline.`, type: 'payment', link: '/orders', data: { orderId: String(payment.order) }, key: `dispute:${dispute.id}` });
  }
  return { outcome: won ? 'disputed' : 'ignored' };
};

module.exports = {
  toCents,
  chargeIdOf,
  mismatchReason,
  settleSucceeded,
  settleFailed,
  settleProcessing,
  settleCanceled,
  settleRefunded,
  settleDispute,
};
