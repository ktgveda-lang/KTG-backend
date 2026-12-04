'use strict';
const mongoose = require('mongoose');
require('./Counter');

const orderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    custom: { type: Boolean, default: false },
    productSlug: { type: String },
    name: { type: String, required: true },
    image: { type: String },
    sku: { type: String },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
    variant: {
      type: { type: String },
      label: { type: String },
      color: { type: String },
    },
    taxable: { type: Boolean, default: true },
    requiresShipping: { type: Boolean, default: true },
    total: { type: Number, required: true },
  },
  { _id: false },
);

const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    note: { type: String },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false },
);

const timelineEntrySchema = new mongoose.Schema({
  kind: { type: String, enum: ['comment', 'event'], default: 'event' },
  message: { type: String, required: true },
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  authorName: { type: String },
  timestamp: { type: Date, default: Date.now },
});

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, unique: true },
    idempotencyKey: { type: String, trim: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    isGuest: { type: Boolean, default: false },

    guest: {
      fullname: String,
      email: String,
      phone: String,
    },
    items: { type: [orderItemSchema], required: true },

    address: {
      fullname: String,
      phone: String,
      line1: String,
      line2: String,
      city: String,
      state: String,
      pincode: String,
      country: { type: String, default: 'India' },
    },

    billingAddress: {
      sameAsShipping: { type: Boolean, default: true },
      fullname: String,
      phone: String,
      line1: String,
      line2: String,
      city: String,
      state: String,
      pincode: String,
      country: String,
    },

    coupon: { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon' },
    couponCode: { type: String },
    couponDiscount: { type: Number, default: 0 },

    manualDiscount: {
      title: { type: String, trim: true },
      type: { type: String, enum: ['percentage', 'flat'], default: 'flat' },
      value: { type: Number, default: 0 },
      amount: { type: Number, default: 0 },
      reason: { type: String, trim: true },
    },

    subtotal: { type: Number, required: true },
    deliveryCharge: { type: Number, default: 0 },
    shippingLabel: { type: String, trim: true },
    shipment: {
      provider: String,
      service: String,
      trackingNumber: String,
      labelId: String,
      labelStatus: { type: String, enum: ['none', 'created', 'voided'], default: 'none' },
      postagePaid: Number,
      labelCreatedAt: Date,
      weightOz: Number,
      scanFormId: String,
      pickupConfirmation: String,
    },
    returnShipment: {
      trackingNumber: String,
      labelId: String,
      postage: Number,
      payer: { type: String, enum: ['store', 'customer'] },
      deductFromRefund: { type: Number, default: 0 },
      createdAt: Date,
      status: String,
      statusCategory: String,
      lastCheckedAt: Date,
      emailedAt: Date,
    },
    shippingQuote: {
      provider: String,
      service: String,
      charged: Number,
      weightOz: Number,
      lengthIn: Number,
      widthIn: Number,
      heightIn: Number,
      destZip: String,
    },
    tax: { type: Number, default: 0 },
    taxRate: { type: Number, default: 0 },
    taxIncluded: { type: Boolean, default: false },
    totalAmount: { type: Number, required: true },

    market: { type: String, trim: true },
    currency: {
      code: { type: String, default: 'USD', uppercase: true, trim: true },
      displayCode: { type: String, uppercase: true, trim: true },
      rate: { type: Number, default: 1 },
    },

    paymentMethod: {
      type: String,
      enum: ['COD', 'UPI', 'card', 'netbanking', 'wallet', 'razorpay', 'stripe', 'afterpay', 'paypal'],
      required: true,
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid', 'failed', 'refunded', 'disputed'],
      default: 'pending',
    },
    paymentId: { type: String },
    paymentDueLater: { type: Boolean, default: false },
    paymentDueAt: { type: Date },

    orderStatus: {
      type: String,
      enum: [
        'placed',
        'processing',
        'shipped',
        'out_for_delivery',
        'delivered',
        'cancelled',
        'returned',
      ],
      default: 'placed',
    },
    statusHistory: [statusHistorySchema],
    timeline: [timelineEntrySchema],

    tracking: {
      trackingNumber: String,
      consignmentId: String,
      shipmentId: String,
      labelRequestId: String,
      labelUrl: String,
      partner: String,
      url: String,
      status: String,
      statusCategory: String,
      estimatedDelivery: String,
      events: [{ _id: false, at: String, description: String, location: String }],
      lastCheckedAt: Date,
    },

    notes: { type: String },
    tags: [{ type: String, trim: true }],
    invoice: { type: String },
    invoiceSentAt: { type: Date },
    invoiceSentTo: { type: String },
    invoiceOptions: {
      lockPrices: { type: Boolean, default: true },
      allowDiscountCodes: { type: Boolean, default: false },
    },

    returnRequest: {
      requested: { type: Boolean, default: false },
      reason: { type: String },
      requestedAt: { type: Date },
      status: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
      },
    },

    cancelledAt: { type: Date },
    deliveredAt: { type: Date },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

orderSchema.pre('save', async function () {
  if (!this.orderNumber) {
    const seq = await mongoose.model('Counter').next('order');
    this.orderNumber = `ORD-${Date.now()}-${String(seq).padStart(6, '0')}`;
  }
});

orderSchema.index(
  { user: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

module.exports = mongoose.model('Order', orderSchema);
