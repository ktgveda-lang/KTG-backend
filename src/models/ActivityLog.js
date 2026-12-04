'use strict';
const mongoose = require('mongoose');

const activityLogSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, trim: true, default: 'Guest / System' },
    actorEmail: { type: String, trim: true, default: '' },
    actorRole: { type: String, trim: true, default: 'guest' },

    module: { type: String, required: true, trim: true, index: true },
    action: { type: String, required: true, trim: true, index: true },
    method: { type: String, trim: true },
    path: { type: String, trim: true },
    targetId: { type: String, trim: true, default: '' },
    summary: { type: String, trim: true, default: '' },

    statusCode: { type: Number, default: 200 },
    ipAddress: { type: String, trim: true, default: '' },
    userAgent: { type: String, trim: true, default: '' },
    metadata: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true },
);

activityLogSchema.index({ createdAt: -1 });
activityLogSchema.index({ module: 1, createdAt: -1 });
activityLogSchema.index({ actor: 1, createdAt: -1 });

module.exports = mongoose.model('ActivityLog', activityLogSchema);
