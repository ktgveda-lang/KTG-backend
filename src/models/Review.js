'use strict';
const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    reviewerName: { type: String, trim: true },
    reviewerRole: { type: String, trim: true },
    reviewerPhoto: { type: String, trim: true },
    isAdminTestimonial: { type: Boolean, default: false },
    rating: { type: Number, required: true, min: 1, max: 5 },
    title: { type: String, trim: true },
    comment: { type: String, trim: true },
    images: [{ type: String }],
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    reported: { type: Boolean, default: false },
    reportReason: { type: String },
    helpfulCount: { type: Number, default: 0 },
    helpfulBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    reply: {
      comment: { type: String },
      repliedAt: { type: Date },
      repliedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
  },
  { timestamps: true },
);

reviewSchema.index(
  { user: 1, product: 1 },
  {
    unique: true,
    partialFilterExpression: {
      user: { $type: 'objectId' },
      product: { $type: 'objectId' },
    },
  },
);

module.exports = mongoose.model('Review', reviewSchema);
