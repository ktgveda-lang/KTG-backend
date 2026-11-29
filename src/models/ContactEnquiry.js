'use strict';
const mongoose = require('mongoose');

const ENQUIRY_TYPES = [
  'General Enquiry',
  'Product Enquiry',
  'Order Related',
  'Partnership',
  'Other',
];

const ENQUIRY_STATUSES = [
  'New',
  'In Progress',
  'Responded',
  'Resolved',
  'Closed',
];

const ENQUIRY_PRIORITIES = ['Low', 'Medium', 'High'];

const contactEnquirySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 160, index: true },
    phone: { type: String, required: true, trim: true, maxlength: 25 },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    enquiryType: {
      type: String,
      enum: ENQUIRY_TYPES,
      default: 'General Enquiry',
      index: true,
    },
    message: { type: String, required: true, trim: true, maxlength: 3000 },
    status: {
      type: String,
      enum: ENQUIRY_STATUSES,
      default: 'New',
      index: true,
    },
    priority: {
      type: String,
      enum: ENQUIRY_PRIORITIES,
      default: 'Medium',
      index: true,
    },
    adminNotes: { type: String, trim: true, default: '', maxlength: 2000 },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    ipAddress: { type: String, trim: true, default: '' },
  },
  { timestamps: true },
);

contactEnquirySchema.index({ createdAt: -1 });
contactEnquirySchema.index({ status: 1, priority: 1, createdAt: -1 });

module.exports = mongoose.model('ContactEnquiry', contactEnquirySchema);
module.exports.ENQUIRY_TYPES = ENQUIRY_TYPES;
module.exports.ENQUIRY_STATUSES = ENQUIRY_STATUSES;
module.exports.ENQUIRY_PRIORITIES = ENQUIRY_PRIORITIES;
