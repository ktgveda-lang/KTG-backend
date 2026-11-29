'use strict';
const mongoose = require('mongoose');

const leadImportHistorySchema = new mongoose.Schema(
  {
    fileName: { type: String, required: true, trim: true },
    importedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    totalRows: { type: Number, default: 0 },
    successfulRows: { type: Number, default: 0 },
    updatedRows: { type: Number, default: 0 },
    skippedRows: { type: Number, default: 0 },
    failedRows: { type: Number, default: 0 },
    duplicateRows: { type: Number, default: 0 },
    duplicateStrategy: {
      type: String,
      enum: ['skip', 'update', 'only_new'],
      default: 'skip',
    },
    errors: [
      {
        row: Number,
        mobile: String,
        reason: String,
      },
    ],
  },
  { timestamps: true, suppressReservedKeysWarning: true },
);

module.exports = mongoose.model('LeadImportHistory', leadImportHistorySchema);
