'use strict';
const mongoose = require('mongoose');

const faqResponseSchema = new mongoose.Schema(
  {
    message: { type: String, required: true, trim: true },
    sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    sentAt: { type: Date, default: Date.now },
    emailStatus: {
      type: String,
      enum: ['sent', 'failed'],
      default: 'sent',
    },
    emailMessageId: { type: String, trim: true },
    emailError: { type: String, trim: true },
  },
  { _id: true },
);

const faqQuestionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    subject: { type: String, trim: true },
    phone: { type: String, trim: true },
    question: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['new', 'read', 'answered', 'archived'],
      default: 'new',
    },
    answer: { type: String, trim: true },
    answeredAt: { type: Date },
    answeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    responses: { type: [faqResponseSchema], default: [] },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    source: { type: String, trim: true, default: 'home-faq' },
    ipAddress: { type: String, trim: true },
    userAgent: { type: String, trim: true },
  },
  { timestamps: true },
);

faqQuestionSchema.index({ status: 1, createdAt: -1 });
faqQuestionSchema.index({ email: 1, createdAt: -1 });

module.exports = mongoose.model('FaqQuestion', faqQuestionSchema);
