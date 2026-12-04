'use strict';
const mongoose = require('mongoose');
const Product = require('@models/Product');
const MetafieldDefinition = require('@models/ProductMetafieldDefinition');

const PRIVATE_KEYS_TTL = 60 * 1000;
let privateKeysCache = { keys: new Set(), at: 0 };

async function getPrivateMetafieldKeys() {
  if (Date.now() - privateKeysCache.at < PRIVATE_KEYS_TTL) return privateKeysCache.keys;
  try {
    const defs = await MetafieldDefinition.find({ 'options.storefrontAccess': false })
      .select('namespace key')
      .lean();
    privateKeysCache = {
      keys: new Set(defs.map((d) => `${d.namespace || 'custom'}.${d.key}`)),
      at: Date.now(),
    };
  } catch (_) {
    privateKeysCache.at = Date.now();
  }
  return privateKeysCache.keys;
}

function stripPrivateMetafields(doc, keys) {
  if (!doc) return doc;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  if (keys.size && Array.isArray(obj.metafields)) {
    obj.metafields = obj.metafields.filter(
      (mf) => !keys.has(`${mf?.namespace || 'custom'}.${mf?.key}`),
    );
  }
  return obj;
}

function isEmptyValue(value) {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function castMetafieldValue(value, type) {
  if (Array.isArray(value)) {
    return value.map((v) => castMetafieldValue(v, type)).filter((v) => !isEmptyValue(v));
  }
  switch (type) {
    case 'integer':
      return Math.trunc(Number(value));
    case 'decimal':
      return Number(value);
    case 'boolean':
      return value === true || value === 'true';
    case 'json':
      if (typeof value !== 'string') return value;
      try {
        return JSON.parse(value);
      } catch (_) {
        return value;
      }
    default:
      return typeof value === 'string' ? value.trim() : value;
  }
}

function sanitizeMetafields(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const cleaned = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const key = String(item.key || '')
      .trim()
      .toLowerCase();
    if (!key) continue;

    const namespace =
      String(item.namespace || 'custom')
        .trim()
        .toLowerCase() || 'custom';
    const fullKey = `${namespace}.${key}`;
    if (seen.has(fullKey)) continue;

    const type = String(item.type || 'single_line_text').trim();
    const value = castMetafieldValue(item.value, type);
    if (isEmptyValue(value) || (typeof value === 'number' && Number.isNaN(value))) continue;

    seen.add(fullKey);
    cleaned.push({
      namespace,
      key,
      name: String(item.name || '').trim(),
      type,
      list: item.list === true || item.list === 'true',
      value,
    });
  }

  return cleaned;
}

const MAX_COLORS = 12;
const num0 = (v) => Math.max(Number(v) || 0, 0);

function calculateFinalPrice(price, discountType, discountValue) {
  const p = Math.max(Number(price) || 0, 0);
  const dv = Math.max(Number(discountValue) || 0, 0);
  let final = p;
  if (discountType === 'percentage') {
    final = p - (p * dv) / 100;
  } else {
    final = p - dv;
  }
  return Math.max(0, Math.round(final * 100) / 100);
}

function buildColors(raw, files) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const colors = [];
  raw.slice(0, MAX_COLORS).forEach((c, i) => {
    const name = String(c?.name || '').trim();
    if (!name || seen.has(name.toLowerCase())) return;
    seen.add(name.toLowerCase());
    const uploaded = (files?.[`colorImages_${i}`] || []).map((f) => f.path);
    const kept = Array.isArray(c.existingImages) ? c.existingImages.filter((u) => typeof u === 'string' && u) : [];
    const sizes = (Array.isArray(c.sizes) ? c.sizes : [])
      .map((s) => ({
        label: String(s?.label || '').trim(),
        stock: num0(s?.stock),
        ...(Number(s?.price) > 0 ? { price: Number(s.price) } : {}),
      }))
      .filter((s) => s.label);
    const hex = /^#[0-9a-f]{3,8}$/i.test(String(c.hex || '').trim()) ? String(c.hex).trim() : undefined;
    colors.push({
      name,
      hex,
      images: [...kept, ...uploaded],
      sizes,
      stock: sizes.length ? sizes.reduce((sum, s) => sum + s.stock, 0) : num0(c.stock),
    });
  });
  return colors;
}

function applyColors(payload, files) {
  if (payload.colors === undefined) return null;
  payload.colors = buildColors(payload.colors, files);
  if (payload.colors.length) {
    payload.variants = [];
    payload.stock = payload.colors.reduce((sum, c) => sum + c.stock, 0);
    const missing = payload.colors.find((c) => c.images.length < 1);
    if (missing) return `Add at least 1 photo for the color "${missing.name}"`;
  }
  return null;
}

function normalizePayload(payload) {
  const jsonFields = [
    'variants',
    'tags',
    'seo',
    'dimensions',
    'package',
    'existingImages',
    'collections',
    'ingredientCards',
    'howToUse',
    'opticalSpecs',
    'powerAiSpecs',
    'whatsInBox',
    'installationGuide',
    'metafields',
    'colors',
  ];
  for (const field of jsonFields) {
    if (payload[field] && typeof payload[field] === 'string') {
      try {
        payload[field] = JSON.parse(payload[field]);
      } catch (_) {
      }
    }
  }

  if (Array.isArray(payload.collections)) {
    payload.collections = payload.collections.filter(Boolean);
  }

  if (payload.metafields !== undefined) {
    payload.metafields = sanitizeMetafields(payload.metafields);
  }

  if (payload.collection === '') payload.collection = null;

  const boolFields = [
    'chargeTax',
    'continueSellingWhenOutOfStock',
    'featured',
    'trackInventory',
    'physicalProduct',
  ];
  for (const field of boolFields) {
    if (payload[field] !== undefined) {
      payload[field] = payload[field] === 'true' || payload[field] === true;
    }
  }

  const numFields = ['price', 'compareAtPrice', 'costPerItem', 'discountValue', 'stock', 'weight'];
  for (const field of numFields) {
    if (payload[field] !== undefined && payload[field] !== '') {
      payload[field] = Number(payload[field]);
    } else if (payload[field] === '') {
      delete payload[field];
    }
  }

  return payload;
}

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PUBLIC_MAX_LIMIT = 48;
const NEW_ARRIVAL_DAYS = 30;
const PUBLIC_SORTS = [
  '-createdAt',
  'createdAt',
  'finalPrice',
  '-finalPrice',
  'name',
  '-name',
  '-avgRating',
];
const PUBLIC_LIST_FIELDS =
  'name slug description ingredientCards images price finalPrice compareAtPrice discountType discountValue productType brand category tags featured stock continueSellingWhenOutOfStock variants colors avgRating reviewCount collection collections createdAt';

const CURSOR_FIELD_TYPE = { createdAt: 'date', finalPrice: 'number', avgRating: 'number', name: 'string' };

const parseSort = (sort) => {
  const dir = sort.startsWith('-') ? -1 : 1;
  return { field: sort.replace(/^-/, ''), dir };
};

const encodeCursor = (doc, field) =>
  Buffer.from(JSON.stringify({ v: doc[field] instanceof Date ? doc[field].toISOString() : doc[field], id: String(doc._id) })).toString('base64url');

const decodeCursor = (raw, field) => {
  try {
    const { v, id } = JSON.parse(Buffer.from(String(raw), 'base64url').toString('utf8'));
    if (!mongoose.isValidObjectId(id)) return null;
    const type = CURSOR_FIELD_TYPE[field];
    const value = type === 'date' ? new Date(v) : type === 'number' ? Number(v) : String(v);
    if ((type === 'date' && Number.isNaN(value.getTime())) || (type === 'number' && !Number.isFinite(value))) return null;
    return { value, id: new mongoose.Types.ObjectId(id) };
  } catch (_) {
    return null;
  }
};

async function runListQuery({ filter, sort, page, limit, cursor }) {
  const base = Product.find(filter).select(PUBLIC_LIST_FIELDS).populate('collection', 'name slug').populate('collections', 'name slug');

  if (cursor === undefined) {
    const [products, total] = await Promise.all([
      base.sort(sort).skip((page - 1) * limit).limit(limit).lean(),
      Product.countDocuments(filter),
    ]);
    return { products, pagination: { total, totalPages: Math.ceil(total / limit), currentPage: page, limit } };
  }

  const { field, dir } = parseSort(sort);
  const decoded = cursor && cursor !== 'start' ? decodeCursor(cursor, field) : null;
  if (cursor && cursor !== 'start' && !decoded) return { error: 'Invalid cursor' };

  const op = dir === 1 ? '$gt' : '$lt';
  const keyset = decoded
    ? { $or: [{ [field]: { [op]: decoded.value } }, { [field]: decoded.value, _id: { [op]: decoded.id } }] }
    : null;
  const pageFilter = keyset ? { $and: [filter, keyset] } : filter;

  const [rows, total] = await Promise.all([
    Product.find(pageFilter)
      .select(PUBLIC_LIST_FIELDS)
      .populate('collection', 'name slug')
      .populate('collections', 'name slug')
      .sort({ [field]: dir, _id: dir })
      .limit(limit + 1)
      .lean(),
    Product.countDocuments(filter),
  ]);
  const hasMore = rows.length > limit;
  const products = hasMore ? rows.slice(0, limit) : rows;
  return {
    products,
    pagination: { total, limit, hasMore, nextCursor: hasMore ? encodeCursor(products[products.length - 1], field) : null },
  };
}

module.exports = {
  getPrivateMetafieldKeys,
  stripPrivateMetafields,
  calculateFinalPrice,
  applyColors,
  normalizePayload,
  escapeRegex,
  PUBLIC_MAX_LIMIT,
  NEW_ARRIVAL_DAYS,
  PUBLIC_SORTS,
  runListQuery,
};
