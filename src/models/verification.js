'use strict';
const mongoose = require('mongoose');

const verificationSchema = new mongoose.Schema(
  {
    user: {
      type: String,
    },
    expiration_at: { type: Date, required: true },
    otp: {
      type: String,
      required: true,
    },
    verified: {
      type: Boolean,
      default: false,
    },
    attempts: { type: Number, default: 0 },
    purpose: { type: String, enum: ['reset', 'login', 'password_change'], default: 'reset' },
  },
  {
    timestamps: true,
  },
);

verificationSchema.set('toJSON', {
  getters: true,
  virtuals: false,
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('Verification', verificationSchema);
