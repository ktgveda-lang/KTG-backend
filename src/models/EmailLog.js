'use strict';
const mongoose = require('mongoose');

const emailLogSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
});

module.exports = mongoose.model('EmailLog', emailLogSchema);
