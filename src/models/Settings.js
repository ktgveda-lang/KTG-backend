'use strict';
const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema(
  {
    _key: { type: String, default: 'app_settings', unique: true },

    general: {
      storeName: { type: String, default: 'KTG Veda' },
      logo: { type: String },
      favicon: { type: String },
      currency: {
        code: { type: String, default: 'INR' },
        symbol: { type: String, default: '₹' },
      },
      language: { type: String, default: 'en' },
      timezone: { type: String, default: 'Asia/Kolkata' },
      contactEmail: { type: String, default: '' },
      contactPhone: { type: String, default: '' },
      whatsappNumber: { type: String, default: '' },
      businessHours: { type: String, default: '' },
      address: { type: String, default: '' },
      socialLinks: {
        facebook: String,
        instagram: String,
        twitter: String,
        youtube: String,
        linkedin: String,
      },
      maintenanceMode: { type: Boolean, default: false },
    },

    tax: {
      gstEnabled: { type: Boolean, default: false },
      gstNumber: { type: String },
      gstRate: { type: Number, default: 18 },
      vatEnabled: { type: Boolean, default: false },
      vatRate: { type: Number, default: 0 },
      taxIncludedInPrice: { type: Boolean, default: false },
    },

    security: {
      twoFactorEnabled: { type: Boolean, default: false },
      sessionTimeoutMinutes: { type: Number, default: 60 },
      maxLoginAttempts: { type: Number, default: 5 },
      loginActivityLog: { type: Boolean, default: true },
    },

    email: {
      smtpHost: { type: String },
      smtpPort: { type: Number, default: 587 },
      smtpUser: { type: String },
      smtpPass: { type: String },
      fromEmail: { type: String },
      fromName: { type: String },
    },

    payment: {
      codEnabled: { type: Boolean, default: false },
      minimumOrderAmount: { type: Number, default: 0 },
      razorpayEnabled: { type: Boolean, default: false },
      razorpayKeyId: { type: String },
      razorpayKeySecret: { type: String },
      stripeEnabled: { type: Boolean, default: false },
      paypalEnabled: { type: Boolean, default: false },
      paypalMode: { type: String, enum: ['sandbox', 'live'], default: 'sandbox' },
      paypalClientId: { type: String, trim: true },
      paypalClientSecret: { type: String, trim: true },
      paypalWebhookId: { type: String, trim: true },
    },

    shipping: {
      shipToCountries: { type: [String], default: ['US'] },
      defaultCountry: { type: String, default: 'US' },
      auspostEnabled: { type: Boolean, default: false },
      auspostEnv: { type: String, enum: ['test', 'production'], default: 'test' },
      auspostApiKey: { type: String },
      auspostPassword: { type: String },
      warehousePostcode: { type: String },
      warehouseName: { type: String },
      warehouseLine1: { type: String },
      warehouseLine2: { type: String },
      warehouseSuburb: { type: String },
      warehouseState: { type: String },
      warehousePhone: { type: String },
      carrierMode: { type: String, enum: ['usps', 'ups', 'both'], default: 'usps' },
      uspsEnabled: { type: Boolean, default: false },
      uspsServices: { type: [String], default: ['USPS_GROUND_ADVANTAGE', 'PRIORITY_MAIL'] },
      uspsHandlingFee: { type: Number, default: 0, min: 0 },
      uspsMarkupPercent: { type: Number, default: 0, min: 0 },
      uspsTareOz: { type: Number, default: 0, min: 0 },
      uspsMarkShippedOnLabel: { type: Boolean, default: false },
      uspsReturnLabelPayer: { type: String, enum: ['store', 'customer'], default: 'store' },
      upsEnabled: { type: Boolean, default: false },
      upsServices: { type: [String], default: ['03', '02', '01'] },
      upsHandlingFee: { type: Number, default: 0, min: 0 },
      upsMarkupPercent: { type: Number, default: 0, min: 0 },
      upsTareOz: { type: Number, default: 0, min: 0 },
      upsMarkShippedOnLabel: { type: Boolean, default: false },
      upsReturnLabelPayer: { type: String, enum: ['store', 'customer'], default: 'store' },
      warehouseCity: { type: String },
      warehouseZip4: { type: String },
      warehouseEmail: { type: String },
      enableStandard: { type: Boolean, default: true },
      accountNumberStandard: { type: String },
      enableSameday: { type: Boolean, default: true },
      accountNumberSameday: { type: String },
      enableStartrack: { type: Boolean, default: true },
      accountNumberStartrack: { type: String },
    },

    notifications: {
      newOrderAlert: { type: Boolean, default: true },
      lowStockAlert: { type: Boolean, default: true },
      lowStockThreshold: { type: Number, default: 10 },
      newVendorAlert: { type: Boolean, default: true },
      newReviewAlert: { type: Boolean, default: false },
      orderEmailToCustomer: { type: Boolean, default: true },
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model('Settings', settingsSchema);
