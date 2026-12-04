'use strict';
const Order = require('@models/Order');
const Payment = require('@models/Payment');
const response = require('@responses');
const {
  createRazorpayOrder,
  verifyRazorpaySignature,
} = require('@services/razorpayService');

module.exports = {
  getAllPayments: async (req, res) => {
    try {
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
      const { status, method, search } = req.query;

      const filter = {};
      if (status) filter.status = status;
      if (method) filter.method = method;
      if (search) {
        const rx = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        filter.$or = [{ gatewayPaymentId: rx }, { gatewayOrderId: rx }];
      }

      const [payments, total, statsAgg] = await Promise.all([
        Payment.find(filter)
          .populate('order', 'orderNumber totalAmount orderStatus paymentStatus address guest')
          .populate('user', 'fullname email phone')
          .sort('-createdAt')
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        Payment.countDocuments(filter),
        Payment.aggregate([
          {
            $group: {
              _id: '$status',
              count: { $sum: 1 },
              amount: { $sum: '$amount' },
            },
          },
        ]),
      ]);

      const stats = {
        totalRevenue: 0,
        successCount: 0,
        pendingCount: 0,
        failedCount: 0,
      };
      for (const row of statsAgg) {
        if (row._id === 'success') {
          stats.totalRevenue = row.amount || 0;
          stats.successCount = row.count || 0;
        } else if (row._id === 'pending') {
          stats.pendingCount = row.count || 0;
        } else if (row._id === 'failed') {
          stats.failedCount = row.count || 0;
        }
      }

      return response.ok(res, {
        data: payments,
        stats,
        pagination: {
          total,
          totalPages: Math.ceil(total / limit) || 1,
          currentPage: page,
          limit,
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  createRazorpayIntent: async (req, res) => {
    try {
      const { orderId } = req.body;
      if (!orderId) return response.badReq(res, { message: 'Order ID is required' });

      const order = await Order.findById(orderId);
      if (!order) return response.notFound(res, { message: 'Order not found' });

      if (order.user && (!req.user?._id || String(order.user) !== String(req.user._id))) {
        return response.unAuthorize(res, { message: 'Access denied' });
      }
      if (order.paymentStatus === 'paid') {
        return response.badReq(res, { message: 'Order is already paid' });
      }

      const amountInPaise = Math.round(Number(order.totalAmount) * 100);
      if (amountInPaise < 100) {
        return response.badReq(res, { message: 'Minimum payable amount is ₹1' });
      }

      const { order: rzpOrder, keyId } = await createRazorpayOrder({
        amountInPaise,
        currency: 'INR',
        receipt: order.orderNumber || String(order._id),
        notes: {
          orderId: String(order._id),
          orderNumber: order.orderNumber || '',
        },
      });

      await Payment.findOneAndUpdate(
        { order: order._id, status: 'pending' },
        {
          $set: {
            order: order._id,
            user: order.user || null,
            amount: order.totalAmount,
            currency: 'INR',
            method: 'razorpay',
            status: 'pending',
            gatewayName: 'razorpay',
            gatewayOrderId: rzpOrder.id,
          },
        },
        { upsert: true, new: true },
      );

      return response.ok(res, {
        data: {
          razorpayOrderId: rzpOrder.id,
          amount: rzpOrder.amount,
          currency: rzpOrder.currency,
          keyId,
          orderId: String(order._id),
          orderNumber: order.orderNumber,
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  verifyRazorpayPayment: async (req, res) => {
    try {
      const {
        orderId,
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      } = req.body;

      if (!orderId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        return response.badReq(res, { message: 'Missing Razorpay verification fields' });
      }

      const order = await Order.findById(orderId);
      if (!order) return response.notFound(res, { message: 'Order not found' });

      if (order.user && (!req.user?._id || String(order.user) !== String(req.user._id))) {
        return response.unAuthorize(res, { message: 'Access denied' });
      }

      const paymentRecord = await Payment.findOne({
        order: order._id,
        gatewayOrderId: razorpay_order_id,
      });
      if (!paymentRecord) {
        return response.badReq(res, { message: 'Invalid payment order reference' });
      }
      if (order.paymentStatus === 'paid' && paymentRecord.status === 'success') {
        return response.ok(res, { message: 'Payment already verified', data: order });
      }

      const valid = await verifyRazorpaySignature({
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
        razorpaySignature: razorpay_signature,
      });

      if (!valid) {
        await Payment.updateOne(
          { _id: paymentRecord._id },
          { $set: { status: 'failed', failureReason: 'Signature verification failed' } },
        );
        return response.badReq(res, { message: 'Payment signature verification failed' });
      }

      await Payment.updateOne(
        { _id: paymentRecord._id },
        {
          $set: {
            status: 'success',
            gatewayPaymentId: razorpay_payment_id,
            gatewaySignature: razorpay_signature,
          },
        },
      );

      order.paymentStatus = 'paid';
      order.paymentId = razorpay_payment_id;
      order.timeline.push({
        kind: 'event',
        message: `Razorpay payment verified (${razorpay_payment_id})`,
        author: order.user || undefined,
        authorName: order.guest?.fullname || 'Customer',
      });
      await order.save();

      return response.ok(res, {
        message: 'Payment verified successfully',
        data: order,
      });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
