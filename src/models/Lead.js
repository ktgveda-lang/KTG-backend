'use strict';
const mongoose = require('mongoose');

const LEAD_STATUSES = [
  'New',
  'Contacted',
  'Interested',
  'Follow-up Required',
  'Converted',
  'Not Interested',
  'Lost',
];

const LEAD_SOURCES = [
  'Website Enquiry',
  'WhatsApp',
  'Facebook Ads',
  'Instagram',
  'Google Ads',
  'Referral',
  'Excel Import',
  'Manual Entry',
  'Other',
];

const CALL_OUTCOMES = [
  'Connected',
  'Not Answered',
  'Busy',
  'Switched Off',
  'Invalid Number',
  'Call Back Requested',
];

const leadSchema = new mongoose.Schema(
  {
    leadCode: { type: String, trim: true, index: true },
    fullname: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, trim: true, index: true },
    alternateMobile: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true, default: '', index: true },
    address: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: '' },
    state: { type: String, trim: true, default: '' },
    postalCode: { type: String, trim: true, default: '' },
    interestedProduct: { type: String, trim: true, default: '' },
    source: { type: String, enum: LEAD_SOURCES, default: 'Manual Entry' },
    status: { type: String, enum: LEAD_STATUSES, default: 'New', index: true },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    notes: { type: String, trim: true, default: '' },
    lastContactedAt: { type: Date, default: null },
    nextFollowUpAt: { type: Date, default: null, index: true },
    followUpTime: { type: String, trim: true, default: '' },
    followUpStatus: {
      type: String,
      enum: ['none', 'scheduled', 'completed', 'missed'],
      default: 'none',
    },
    statusHistory: [
      {
        fromStatus: { type: String },
        toStatus: { type: String },
        reason: { type: String, default: '' },
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        changedAt: { type: Date, default: Date.now },
      },
    ],
    callLogs: [
      {
        outcome: { type: String, enum: CALL_OUTCOMES, required: true },
        notes: { type: String, default: '' },
        calledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        calledAt: { type: Date, default: Date.now },
        nextFollowUpAt: { type: Date, default: null },
      },
    ],
    followUps: [
      {
        date: { type: Date, required: true },
        time: { type: String, default: '' },
        notes: { type: String, default: '' },
        status: {
          type: String,
          enum: ['scheduled', 'completed', 'missed'],
          default: 'scheduled',
        },
        assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        completedAt: { type: Date, default: null },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    activities: [
      {
        type: { type: String, required: true },
        description: { type: String, required: true },
        actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    conversion: {
      convertedAt: { type: Date, default: null },
      notes: { type: String, default: '' },
      purchasedProduct: { type: String, default: '' },
      linkedUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      linkedOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
      convertedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true },
);

leadSchema.index({ createdAt: -1 });
leadSchema.index({ status: 1, nextFollowUpAt: 1 });

module.exports = mongoose.model('Lead', leadSchema);
module.exports.LEAD_STATUSES = LEAD_STATUSES;
module.exports.LEAD_SOURCES = LEAD_SOURCES;
module.exports.CALL_OUTCOMES = CALL_OUTCOMES;
