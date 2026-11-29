'use strict';
const mongoose = require('mongoose');

const variantOptionSchema = new mongoose.Schema(
  {
    label: { type: String, required: true },
    price: { type: Number },
    stock: { type: Number, default: 0 },
    sku: { type: String },
  },
  { _id: false },
);

const variantSchema = new mongoose.Schema(
  {
    type: { type: String, required: true },
    options: [variantOptionSchema],
  },
  { _id: false },
);

const colorSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    hex: { type: String, trim: true },
    images: [{ type: String }],
    stock: { type: Number, default: 0 },
    sizes: [variantOptionSchema],
  },
  { _id: false },
);

const ingredientCardSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true },
    text: { type: String, trim: true },
    icon: { type: String, trim: true },
  },
  { _id: false },
);

const metafieldSchema = new mongoose.Schema(
  {
    namespace: { type: String, trim: true, lowercase: true, default: 'custom' },
    key: { type: String, trim: true, lowercase: true, required: true },
    name: { type: String, trim: true },
    type: { type: String, trim: true, default: 'single_line_text' },
    list: { type: Boolean, default: false },
    value: { type: mongoose.Schema.Types.Mixed },
  },
  { _id: false },
);

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, unique: true, lowercase: true, trim: true },
    description: { type: String, trim: true },
    ingredientsTitle: { type: String, trim: true },
    ingredientCards: [ingredientCardSchema],
    howToUse: [{ type: String, trim: true }],
    price: { type: Number, required: true, min: 0 },
    discountType: { type: String, enum: ['percentage', 'flat'], default: 'flat' },
    discountValue: { type: Number, default: 0, min: 0 },
    finalPrice: { type: Number, default: 0 },
    sku: { type: String, trim: true },
    stock: { type: Number, default: 0, min: 0 },
    images: [{ type: String }],
    video: { type: String, default: '' },
    collection: { type: mongoose.Schema.Types.ObjectId, ref: 'Collection' },
    collections: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Collection' }],
    category: { type: String, trim: true },
    brand: { type: String, trim: true },
    productType: { type: String, trim: true },
    variants: [variantSchema],
    colors: [colorSchema],
    metafields: [metafieldSchema],
    tags: [{ type: String }],
    compareAtPrice: { type: Number, default: 0 },
    chargeTax: { type: Boolean, default: true },
    costPerItem: { type: Number },
    barcode: { type: String, trim: true },
    continueSellingWhenOutOfStock: { type: Boolean, default: false },
    countryOfOrigin: { type: String, trim: true },
    hsCode: { type: String, trim: true },
    package: {
      type: { type: String, enum: ['box', 'envelope', 'soft_package'], default: 'box' },
      length: Number,
      width: Number,
      height: Number,
      dimensionUnit: { type: String, enum: ['cm', 'in'], default: 'cm' },
      emptyWeight: Number,
      weightUnit: { type: String, enum: ['kg', 'g', 'lb', 'oz'], default: 'kg' },
      name: String,
      isDefault: { type: Boolean, default: false },
    },
    weight: { type: Number },
    weightUnit: { type: String, enum: ['kg', 'g', 'lb', 'oz'], default: 'kg' },
    physicalProduct: { type: Boolean, default: true },
    trackInventory: { type: Boolean, default: true },
    channels: { type: [String], enum: ['online_store', 'pos'], default: ['online_store'] },
    dimensions: {
      length: Number,
      width: Number,
      height: Number,
    },
    opticalSpecs: [
      {
        label: { type: String, trim: true },
        value: { type: String, trim: true },
      },
    ],
    powerAiSpecs: [
      {
        label: { type: String, trim: true },
        value: { type: String, trim: true },
      },
    ],
    whatsInBox: [{ type: String, trim: true }],
    installationGuide: [
      {
        title: { type: String, trim: true },
        detail: { type: String, trim: true },
      },
    ],
    seo: {
      metaTitle: String,
      metaDescription: String,
      metaKeywords: [String],
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'draft'],
      default: 'active',
    },
    featured: { type: Boolean, default: false },
    avgRating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0 },
    vendor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, suppressReservedKeysWarning: true },
);

productSchema.pre('save', async function () {
  if (!this.slug) {
    this.slug = this.name
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');
  }
  if (this.discountType === 'percentage') {
    this.finalPrice = this.price - (this.price * this.discountValue) / 100;
  } else {
    this.finalPrice = this.price - this.discountValue;
  }
  if (this.finalPrice < 0) this.finalPrice = 0;
});

module.exports = mongoose.model('Product', productSchema);
