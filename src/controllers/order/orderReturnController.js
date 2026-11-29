'use strict';
const Order = require('@models/Order');
const Payment = require('@models/Payment');
const response = require('@responses');
const notify = require('@lib/notify');
const customerMail = require('@lib/customerMail');
const stripeService = require('@services/stripeService');
const paypalService = require('@services/paypalService');
const { CANCELLABLE, releaseOrderHold } = require('./orderHelpers');

module.exports = {
  cancelOrder: async (req, res) => {
    try {
      const order = await Order.findById(req.params.id);
      if (!order) return response.notFound(res, { message: 'Order not found' });

      if (String(order.user) !== String(req.user._id)) {
        return response.notFound(res, { message: 'Order not found' });
      }

      if (!CANCELLABLE.includes(order.orderStatus)) {
        return response.badReq(res, {
          message: `Order cannot be cancelled at '${order.orderStatus}' stage`,
        });
      }

      let refunded = false;
      if (order.paymentStatus === 'paid') {
        const payment = await Payment.findOne({ order: order._id, status: 'success' });
        if (payment?.method === 'stripe' && payment.gatewayPaymentId?.startsWith('pi_')) {
          try {
            const refund = await stripeService.refundPaymentIntent(payment.gatewayPaymentId, {
              orderId: String(order._id),
            });
            payment.refunds.push({
              amount: payment.amount,
              reason: 'Order cancelled by customer',
              status: refund.status === 'failed' ? 'failed' : 'processed',
              gatewayRefundId: refund.id,
              refundedAt: new Date(),
            });
            payment.status = 'refunded';
            payment.refundedCents = Math.round(payment.amount * 100);
            payment.reservedCents = payment.refundedCents;
            await payment.save();
            order.paymentStatus = 'refunded';
            refunded = true;
          } catch (refundError) {
            console.error('Refund on cancel failed:', refundError?.message || refundError);
            return response.badReq(res, {
              message: "We couldn't process the refund automatically. Please contact support to cancel this order.",
            });
          }
        } else if (payment?.method === 'paypal' && (payment.gatewayPaymentId || payment.captureId)) {
          try {
            const captureId = payment.gatewayPaymentId || payment.captureId;
            const refund = await paypalService.refundCapture(captureId, {
              amount: payment.amount,
              currency: payment.currency,
              reason: 'Order cancelled by customer',
            });
            payment.refunds.push({
              amount: payment.amount,
              reason: 'Order cancelled by customer',
              status: 'processed',
              gatewayRefundId: refund.id,
              refundedAt: new Date(),
            });
            payment.status = 'refunded';
            payment.refundedCents = Math.round(payment.amount * 100);
            payment.reservedCents = payment.refundedCents;
            await payment.save();
            order.paymentStatus = 'refunded';
            refunded = true;
          } catch (refundError) {
            console.error('PayPal refund on cancel failed:', refundError?.message || refundError);
            return response.badReq(res, {
              message: "We couldn't process the refund automatically. Please contact support to cancel this order.",
            });
          }
        } else if (payment) {
          return response.badReq(res, {
            message: 'This paid order must be cancelled through support. Please contact us.',
          });
        }
      }

      await releaseOrderHold(order);

      order.orderStatus = 'cancelled';
      order.cancelledAt = new Date();
      order.statusHistory.push({
        status: 'cancelled',
        note: req.body.reason || 'Cancelled by customer',
        updatedBy: req.user._id,
      });

      await order.save();
      customerMail.orderCancelled(order._id, { refunded, reason: req.body.reason });
      customerMail.adminOrderCancelled(order._id, { reason: req.body.reason });
      return response.ok(res, {
        message: refunded ? 'Order cancelled and refunded' : 'Order cancelled',
        data: order,
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  requestReturn: async (req, res) => {
    try {
      const { reason } = req.body;
      const order = await Order.findById(req.params.id);
      if (!order) return response.notFound(res, { message: 'Order not found' });

      if (String(order.user) !== String(req.user._id)) {
        return response.notFound(res, { message: 'Order not found' });
      }

      if (order.orderStatus !== 'delivered') {
        return response.badReq(res, {
          message: 'Return can only be requested for delivered orders',
        });
      }

      if (order.returnRequest?.requested) {
        return response.badReq(res, { message: 'Return already requested' });
      }

      order.returnRequest = { requested: true, reason, requestedAt: new Date(), status: 'pending' };
      await order.save();

      customerMail.returnRequested(order._id, { reason });
      customerMail.adminReturnRequested(order._id, reason);
      notify.toAdmins({ title: 'Return requested', message: `Order ${notify.orderRef(order)}: ${String(reason || 'no reason given').slice(0, 120)}`, type: 'return', link: notify.orderLink(order), data: notify.orderData(order), key: `return-req:${order._id}` });
      return response.ok(res, { message: 'Return request submitted', data: order });
    } catch (error) {
      return response.error(res, error);
    }
  },

  handleReturn: async (req, res) => {
    try {
      const { status } = req.body;
      if (!['approved', 'rejected'].includes(status)) {
        return response.badReq(res, { message: 'Invalid return status' });
      }

      const order = await Order.findById(req.params.id);
      if (!order) return response.notFound(res, { message: 'Order not found' });
      if (!order.returnRequest?.requested) {
        return response.badReq(res, { message: 'No return request found' });
      }

      order.returnRequest.status = status;
      if (status === 'approved') {
        order.orderStatus = 'returned';
        order.statusHistory.push({ status: 'returned', updatedBy: req.user._id });
      }

      await order.save();
      if (status === 'approved') customerMail.returnApproved(order._id);
      else customerMail.returnRejected(order._id, { note: req.body.note });
      notify.toUser(notify.userIdOf(order), {
        title: status === 'approved' ? 'Return approved' : 'Return not approved',
        message: status === 'approved' ? `Your return for order ${notify.orderRef(order)} was approved. We'll email your prepaid return label.` : `Your return request for order ${notify.orderRef(order)} was not approved. Contact us if you have questions.`,
        type: 'return', link: '/account/orders', data: notify.orderData(order), key: `return-${status}:${order._id}`,
      });
      return response.ok(res, { message: `Return ${status}`, data: order });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
