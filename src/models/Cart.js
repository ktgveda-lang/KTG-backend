'use strict';
const mongoose = require('mongoose');

const cartItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true, min: 1, default: 1 },
    variant: {
      type: { type: String },
      label: { type: String },
      color: { type: String },
    },
    price: { type: Number, required: true },
    total: { type: Number, required: true },
  },
  { _id: false },
);

const cartSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    items: [cartItemSchema],
    savedForLater: [cartItemSchema],
    coupon: { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon' },
    couponCode: { type: String },
    couponDiscount: { type: Number, default: 0 },
    subtotal: { type: Number, default: 0 },
  },
  { timestamps: true },
);

cartSchema.pre('save', async function () {
  this.subtotal = this.items.reduce((sum, item) => sum + item.total, 0);
});

module.exports = mongoose.model('Cart', cartSchema);
