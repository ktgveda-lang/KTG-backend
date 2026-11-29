'use strict';
const mongoose = require('mongoose');

const shippingLabelSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    kind: { type: String, enum: ['outbound', 'return'], default: 'outbound' },
    status: { type: String, enum: ['pending', 'created', 'voided', 'failed'], default: 'pending' },
    provider: { type: String, default: 'usps' },
    service: String,
    trackingNumber: { type: String, index: true, sparse: true },
    postage: Number,
    weightOz: Number,
    pdf: { type: Buffer, select: false },
    pdfBytes: Number,
    uspsMeta: mongoose.Schema.Types.Mixed,
    error: String,
    ambiguous: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    voidedAt: Date,
  },
  { timestamps: true },
);

shippingLabelSchema.index({ order: 1, kind: 1 }, { unique: true, partialFilterExpression: { status: { $in: ['pending', 'created'] } } });

module.exports = mongoose.model('ShippingLabel', shippingLabelSchema);
