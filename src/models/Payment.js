'use strict';
const mongoose = require('mongoose');

const refundSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true },
    reason: { type: String, trim: true },
    status: {
      type: String,
      enum: ['pending', 'processed', 'failed'],
      default: 'pending',
    },
    gatewayRefundId: { type: String },
    refundedAt: { type: Date },
    refundedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

const paymentSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    method: {
      type: String,
      enum: ['COD', 'UPI', 'card', 'netbanking', 'wallet', 'razorpay', 'stripe', 'afterpay', 'paypal'],
      required: true,
    },
    status: {
      type: String,
      enum: [
        'pending',
        'processing',
        'success',
        'failed',
        'canceled',
        'review',
        'refunded',
        'partially_refunded',
        'disputed',
      ],
      default: 'pending',
    },
    gatewayName: { type: String, trim: true },
    gatewayOrderId: { type: String, trim: true },
    gatewayPaymentId: { type: String, trim: true },
    gatewayChargeId: { type: String, trim: true },
    gatewaySignature: { type: String },

    refunds: [refundSchema],
    reservedCents: { type: Number, default: 0, min: 0 },
    refundedCents: { type: Number, default: 0, min: 0 },

    failureReason: { type: String },
    metadata: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true },
);

paymentSchema.index(
  { order: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } },
);

paymentSchema.index(
  { gatewayPaymentId: 1 },
  { unique: true, partialFilterExpression: { gatewayPaymentId: { $type: 'string' } } },
);
paymentSchema.index({ gatewayChargeId: 1 }, { sparse: true });

module.exports = mongoose.model('Payment', paymentSchema);
