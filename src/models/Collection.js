'use strict';
const mongoose = require('mongoose');

const collectionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, unique: true, lowercase: true, trim: true },
    description: { type: String, trim: true },
    image: { type: String },
    banner: { type: String },
    parent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Collection',
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
    featured: { type: Boolean, default: false },
    sortOrder: { type: Number, default: 0 },
    seo: {
      metaTitle: String,
      metaDescription: String,
      metaKeywords: [String],
    },
    type: { type: String, enum: ['manual', 'smart'], default: 'manual' },
    products: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
    conditions: [{ field: String, operator: String, value: String }],
    channels: { type: [String] },
    themeTemplate: { type: String, default: 'collection' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

collectionSchema.pre('save', async function () {
  if (!this.slug) {
    this.slug = this.name
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');
  }
});

module.exports = mongoose.model('Collection', collectionSchema);
