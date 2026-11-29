'use strict';
const mongoose = require('mongoose');

const METAFIELD_TYPES = [
  'single_line_text',
  'multi_line_text',
  'rich_text',
  'integer',
  'decimal',
  'boolean',
  'date',
  'url',
  'color',
  'json',
];

const validationSchema = new mongoose.Schema(
  {
    required: { type: Boolean, default: false },
    minLength: { type: Number },
    maxLength: { type: Number },
    min: { type: Number },
    max: { type: Number },
    regex: { type: String, trim: true },
    choices: [{ type: String, trim: true }],
  },
  { _id: false },
);

const optionsSchema = new mongoose.Schema(
  {
    filterable: { type: Boolean, default: false },
    collectionCondition: { type: Boolean, default: false },
    storefrontAccess: { type: Boolean, default: true },
    analytics: { type: Boolean, default: false },
  },
  { _id: false },
);

const definitionSchema = new mongoose.Schema(
  {
    namespace: { type: String, trim: true, lowercase: true, default: 'custom' },
    key: { type: String, required: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    type: { type: String, enum: METAFIELD_TYPES, default: 'single_line_text' },
    list: { type: Boolean, default: false },
    validation: { type: validationSchema, default: () => ({}) },
    options: { type: optionsSchema, default: () => ({}) },
    position: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

definitionSchema.index({ namespace: 1, key: 1 }, { unique: true });

definitionSchema.virtual('fullKey').get(function () {
  return `${this.namespace}.${this.key}`;
});

const model = mongoose.model('ProductMetafieldDefinition', definitionSchema);
model.METAFIELD_TYPES = METAFIELD_TYPES;

module.exports = model;
