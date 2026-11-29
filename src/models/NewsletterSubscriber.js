'use strict';
const mongoose = require('mongoose');

const newsletterSubscriberSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    status: { type: String, enum: ['pending', 'confirmed', 'unsubscribed'], default: 'pending' },
    confirmToken: { type: String },
    confirmTokenExpires: { type: Date },
    confirmedAt: { type: Date },
    unsubscribedAt: { type: Date },
  },
  { timestamps: true },
);

module.exports = mongoose.model('NewsletterSubscriber', newsletterSubscriberSchema);
