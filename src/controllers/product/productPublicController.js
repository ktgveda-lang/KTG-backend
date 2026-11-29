'use strict';
const mongoose = require('mongoose');
const Product = require('@models/Product');
const Collection = require('@models/Collection');
const response = require('@responses');
const {
  getPrivateMetafieldKeys,
  stripPrivateMetafields,
  escapeRegex,
  PUBLIC_MAX_LIMIT,
  NEW_ARRIVAL_DAYS,
  PUBLIC_SORTS,
  runListQuery,
} = require('./productHelpers');

const splitValues = (value) =>
  String(value || '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

async function applyCollectionFilter(filter, collection) {
  const rawValues = splitValues(collection);
  const objectIds = rawValues.filter((v) => mongoose.isValidObjectId(v));
  const slugs = rawValues
    .filter((v) => !mongoose.isValidObjectId(v))
    .map((v) => v.toLowerCase());
  const orConditions = [];
  if (objectIds.length) orConditions.push({ _id: { $in: objectIds } });
  if (slugs.length) orConditions.push({ slug: { $in: slugs } });

  const foundCollections = orConditions.length
    ? await Collection.find({ $or: orConditions, status: 'active' }).select('_id').lean()
    : [];

  if (!foundCollections.length) return false;

  const directIds = foundCollections.map((c) => c._id);
  const childCollections = await Collection.find({
    parent: { $in: directIds },
    status: 'active',
  })
    .select('_id')
    .lean();
  const collectionIds = [...directIds, ...childCollections.map((c) => c._id)];
  const colFilter = {
    $or: [{ collection: { $in: collectionIds } }, { collections: { $in: collectionIds } }],
  };
  if (filter.$and) {
    filter.$and.push(colFilter);
  } else {
    filter.$and = [colFilter];
  }
  return true;
}

module.exports = {
  getBySlug: async (req, res) => {
    try {
      const { updateProductRating } = require('@lib/productRating');
      let product = await Product.findOne({ slug: req.params.slug, status: 'active' })
        .populate('collection', 'name slug')
        .populate('collections', 'name slug');

      if (!product) return response.notFound(res, { message: 'Product not found' });

      await updateProductRating(product._id);
      product = await Product.findById(product._id)
        .populate('collection', 'name slug')
        .populate('collections', 'name slug');

      const privateKeys = await getPrivateMetafieldKeys();
      return response.ok(res, { data: stripPrivateMetafields(product, privateKeys) });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getFeatured: async (req, res) => {
    try {
      const products = await Product.find({ featured: true, status: 'active' })
        .sort('-createdAt')
        .limit(20);
      const privateKeys = await getPrivateMetafieldKeys();
      return response.ok(res, {
        data: products.map((p) => stripPrivateMetafields(p, privateKeys)),
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getPublic: async (req, res) => {
    try {
      const {
        search,
        collection,
        category,
        brand,
        minPrice,
        maxPrice,
        productType,
        featured,
        newArrival,
      } = req.query;

      const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), PUBLIC_MAX_LIMIT);
      const sort = PUBLIC_SORTS.includes(req.query.sort) ? req.query.sort : '-createdAt';

      const filter = { status: 'active' };
      if (req.query.deals === '1' || req.query.onSale === 'true') {
        filter.discountValue = { $gt: 0 };
      }

      if (search) {
        const rx = escapeRegex(String(search).slice(0, 80));
        filter.$or = [
          { name: { $regex: rx, $options: 'i' } },
          { brand: { $regex: rx, $options: 'i' } },
          { productType: { $regex: rx, $options: 'i' } },
          { tags: { $in: [new RegExp(rx, 'i')] } },
        ];
      }

      if (collection && !(await applyCollectionFilter(filter, collection))) {
        return response.ok(res, {
          data: [],
          pagination: { total: 0, totalPages: 0, currentPage: page, limit },
        });
      }

      if (category) filter.category = String(category);
      if (brand) filter.brand = { $regex: escapeRegex(String(brand)), $options: 'i' };

      const productTypes = splitValues(productType);
      if (productTypes.length) filter.productType = { $in: productTypes };

      if (featured === 'true') filter.featured = true;
      if (newArrival === 'true') {
        filter.createdAt = { $gte: new Date(Date.now() - NEW_ARRIVAL_DAYS * 24 * 60 * 60 * 1000) };
      }

      if (minPrice || maxPrice) {
        filter.finalPrice = {};
        if (Number.isFinite(Number(minPrice))) filter.finalPrice.$gte = Number(minPrice);
        if (Number.isFinite(Number(maxPrice))) filter.finalPrice.$lte = Number(maxPrice);
      }

      const result = await runListQuery({ filter, sort, page, limit, cursor: req.query.cursor });
      if (result.error) return response.badReq(res, { message: result.error });

      return response.ok(res, { data: result.products, pagination: result.pagination });
    } catch (error) {
      return response.error(res, error);
    }
  },

  search: async (req, res) => {
    try {
      const q = req.query.q || req.query.search || req.query.keyword || '';
      const {
        collection,
        category,
        brand,
        minPrice,
        maxPrice,
        productType,
        sort: rawSort,
      } = req.query;

      const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), PUBLIC_MAX_LIMIT);
      const sort = PUBLIC_SORTS.includes(rawSort) ? rawSort : '-createdAt';

      const filter = { status: 'active' };
      if (req.query.deals === '1' || req.query.onSale === 'true') {
        filter.discountValue = { $gt: 0 };
      }

      const trimmedQ = String(q).trim().slice(0, 80);
      if (trimmedQ) {
        const rx = escapeRegex(trimmedQ);
        filter.$or = [
          { name: { $regex: rx, $options: 'i' } },
          { brand: { $regex: rx, $options: 'i' } },
          { productType: { $regex: rx, $options: 'i' } },
          { description: { $regex: rx, $options: 'i' } },
          { sku: { $regex: rx, $options: 'i' } },
          { tags: { $in: [new RegExp(rx, 'i')] } },
        ];
      }

      if (collection && !(await applyCollectionFilter(filter, collection))) {
        return response.ok(res, {
          data: [],
          pagination: { total: 0, totalPages: 0, currentPage: page, limit },
          query: trimmedQ,
          totalResults: 0,
        });
      }

      if (category) filter.category = String(category);
      if (brand) filter.brand = { $regex: escapeRegex(String(brand)), $options: 'i' };

      const productTypes = splitValues(productType);
      if (productTypes.length) filter.productType = { $in: productTypes };

      if (minPrice || maxPrice) {
        filter.finalPrice = {};
        if (Number.isFinite(Number(minPrice))) filter.finalPrice.$gte = Number(minPrice);
        if (Number.isFinite(Number(maxPrice))) filter.finalPrice.$lte = Number(maxPrice);
      }

      const result = await runListQuery({ filter, sort, page, limit, cursor: req.query.cursor });
      if (result.error) return response.badReq(res, { message: result.error });

      return response.ok(res, {
        data: result.products,
        pagination: result.pagination,
        query: trimmedQ,
        totalResults: result.pagination.total,
      });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
