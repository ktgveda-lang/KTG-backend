'use strict';
const mongoose = require('mongoose');

const shippingPartnerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    logo: { type: String },
    trackingUrlTemplate: { type: String, trim: true },
    supportedModes: {
      type: [String],
      enum: ['surface', 'air', 'express'],
      default: ['surface'],
    },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

module.exports = mongoose.model('ShippingPartner', shippingPartnerSchema);
