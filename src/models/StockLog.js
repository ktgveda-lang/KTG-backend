'use strict';
const mongoose = require('mongoose');

const stockLogSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    variant: { color: { type: String }, label: { type: String } },
    type: {
      type: String,
      enum: ['in', 'out', 'adjustment', 'return', 'damage'],
      required: true,
    },
    quantity: { type: Number, required: true },
    previousStock: { type: Number, required: true },
    newStock: { type: Number, required: true },
    reason: { type: String, trim: true },
    referenceType: {
      type: String,
      enum: ['order', 'supplier', 'manual', 'return', 'damage'],
      default: 'manual',
    },
    referenceId: { type: mongoose.Schema.Types.ObjectId },
    notes: { type: String, trim: true },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

stockLogSchema.index({ product: 1, createdAt: -1 });

module.exports = mongoose.model('StockLog', stockLogSchema);
