'use strict';
const Collection = require('@models/Collection');
const response = require('@responses');
const {
  syncProductsOfCollection,
  detachCollection,
} = require('@lib/collectionProducts');

const PRODUCT_FIELDS = 'name slug price finalPrice images status stock sku';

function normalizePayload(payload) {
  for (const field of ['seo', 'channels', 'conditions', 'products']) {
    if (typeof payload[field] === 'string') {
      try { payload[field] = JSON.parse(payload[field]); } catch (_) { }
    }
  }

  if (Array.isArray(payload.products)) {
    payload.products = [...new Set(payload.products.filter(Boolean).map(String))];
  }
  if (payload.featured !== undefined) {
    payload.featured = payload.featured === 'true' || payload.featured === true;
  }
  if (payload.sortOrder !== undefined && payload.sortOrder !== '') {
    payload.sortOrder = Number(payload.sortOrder);
  }
  if (payload.parent === '' || payload.parent === 'null') payload.parent = null;

  return payload;
}

module.exports = {
  create: async (req, res) => {
    try {
      const payload = normalizePayload({ ...req.body, createdBy: req.user._id });

      if (req.files?.image?.[0]) payload.image = req.files.image[0].path;
      if (req.files?.banner?.[0]) payload.banner = req.files.banner[0].path;

      const exists = await Collection.findOne({ name: payload.name, parent: payload.parent || null });
      if (exists) return response.conflict(res, { message: 'Collection already exists' });

      const collection = await Collection.create(payload);
      await syncProductsOfCollection(collection._id, collection.products);
      await collection.populate('products', PRODUCT_FIELDS);

      return response.created(res, { message: 'Collection created successfully', data: collection });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getAll: async (req, res) => {
    try {
      let { page = 1, limit = 50, search, status, parent, featured, type } = req.query;
      page = parseInt(page);
      limit = parseInt(limit);

      const filter = {};
      if (search) filter.name = { $regex: search, $options: 'i' };
      if (status) filter.status = status;
      if (type) filter.type = type;
      if (featured !== undefined) filter.featured = featured === 'true';
      if (parent === 'null' || parent === '') {
        filter.parent = null;
      } else if (parent) {
        filter.parent = parent;
      }

      const [collections, total] = await Promise.all([
        Collection.find(filter)
          .populate('parent', 'name slug')
          .sort({ sortOrder: 1, createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit),
        Collection.countDocuments(filter),
      ]);

      return response.ok(res, {
        data: collections,
        pagination: { total, totalPages: Math.ceil(total / limit), currentPage: page, limit },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getTree: async (req, res) => {
    try {
      const parents = await Collection.find({ parent: null, status: 'active' }).sort({ sortOrder: 1 });
      const children = await Collection.find({ parent: { $ne: null }, status: 'active' }).sort({ sortOrder: 1 });

      const tree = parents.map((p) => ({
        ...p.toObject(),
        subcollections: children.filter((c) => String(c.parent) === String(p._id)),
      }));

      return response.ok(res, { data: tree });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getById: async (req, res) => {
    try {
      const collection = await Collection.findById(req.params.id)
        .populate('parent', 'name slug')
        .populate('products', PRODUCT_FIELDS);
      if (!collection) return response.notFound(res, { message: 'Collection not found' });
      return response.ok(res, { data: collection });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getBySlug: async (req, res) => {
    try {
      const collection = await Collection.findOne({ slug: req.params.slug, status: 'active' })
        .populate('parent', 'name slug')
        .populate('products', PRODUCT_FIELDS);
      if (!collection) return response.notFound(res, { message: 'Collection not found' });
      return response.ok(res, { data: collection });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getSubcollections: async (req, res) => {
    try {
      const subcollections = await Collection.find({ parent: req.params.id, status: 'active' }).sort({ sortOrder: 1 });
      return response.ok(res, { data: subcollections });
    } catch (error) {
      return response.error(res, error);
    }
  },

  update: async (req, res) => {
    try {
      const payload = normalizePayload({ ...req.body });
      if (req.files?.image?.[0]) payload.image = req.files.image[0].path;
      if (req.files?.banner?.[0]) payload.banner = req.files.banner[0].path;

      const previous = await Collection.findById(req.params.id).select('products').lean();
      if (!previous) return response.notFound(res, { message: 'Collection not found' });

      const collection = await Collection.findByIdAndUpdate(
        req.params.id,
        { $set: payload },
        { new: true, runValidators: true },
      ).populate('products', PRODUCT_FIELDS);
      if (!collection) return response.notFound(res, { message: 'Collection not found' });

      if (Array.isArray(payload.products)) {
        await syncProductsOfCollection(collection._id, payload.products, previous.products);
      }

      return response.ok(res, { message: 'Collection updated', data: collection });
    } catch (error) {
      return response.error(res, error);
    }
  },

  addProducts: async (req, res) => {
    try {
      const productIds = (Array.isArray(req.body.productIds) ? req.body.productIds : []).filter(Boolean);
      const collection = await Collection.findByIdAndUpdate(
        req.params.id,
        { $addToSet: { products: { $each: productIds } } },
        { new: true },
      ).populate('products', PRODUCT_FIELDS);
      if (!collection) return response.notFound(res, { message: 'Collection not found' });

      await syncProductsOfCollection(collection._id, productIds, []);

      return response.ok(res, { message: 'Products added to collection', data: collection });
    } catch (error) {
      return response.error(res, error);
    }
  },

  removeProducts: async (req, res) => {
    try {
      const productIds = (Array.isArray(req.body.productIds) ? req.body.productIds : []).filter(Boolean);
      const collection = await Collection.findByIdAndUpdate(
        req.params.id,
        { $pull: { products: { $in: productIds } } },
        { new: true },
      ).populate('products', PRODUCT_FIELDS);
      if (!collection) return response.notFound(res, { message: 'Collection not found' });

      await syncProductsOfCollection(collection._id, [], productIds);

      return response.ok(res, { message: 'Products removed from collection', data: collection });
    } catch (error) {
      return response.error(res, error);
    }
  },

  remove: async (req, res) => {
    try {
      const hasChildren = await Collection.exists({ parent: req.params.id });
      if (hasChildren) {
        return response.badReq(res, {
          message: 'Cannot delete collection with subcollections. Remove subcollections first.',
        });
      }

      const collection = await Collection.findByIdAndDelete(req.params.id);
      if (!collection) return response.notFound(res, { message: 'Collection not found' });

      await detachCollection(collection._id);

      return response.ok(res, { message: 'Collection deleted' });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
