'use strict';
const mongoose = require('mongoose');

const shippingChargeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    partner: { type: mongoose.Schema.Types.ObjectId, ref: 'ShippingPartner' },
    minWeight: { type: Number, default: 0 },
    maxWeight: { type: Number },
    baseCharge: { type: Number, required: true, min: 0 },
    perKgCharge: { type: Number, default: 0 },
    estimatedDays: { type: String, trim: true, default: '3-5' },
    applicableStates: [{ type: String, trim: true }],
    freeShippingAbove: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

module.exports = mongoose.model('ShippingCharge', shippingChargeSchema);
