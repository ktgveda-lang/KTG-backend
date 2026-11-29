'use strict';
const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['order', 'offer', 'delivery', 'wishlist', 'payment', 'system', 'return'],
      default: 'system',
    },
    channel: {
      type: String,
      enum: ['in_app', 'push', 'email', 'sms'],
      default: 'in_app',
    },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date },
    image: { type: String },
    link: { type: String },
    data: { type: mongoose.Schema.Types.Mixed },
    isBroadcast: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

notificationSchema.index({ user: 1, isRead: 1 });

module.exports = mongoose.model('Notification', notificationSchema);
