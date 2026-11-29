'use strict';
const Product = require('@models/Product');
const { shippingDataIssue, touchesShippingData } = require('@lib/shippingData');
const response = require('@responses');
const { syncCollectionsOfProduct, detachProduct } = require('@lib/collectionProducts');
const {
  calculateFinalPrice,
  applyColors,
  normalizePayload,
  escapeRegex,
} = require('./productHelpers');

module.exports = {
  create: async (req, res) => {
    try {
      const payload = normalizePayload({ ...req.body, createdBy: req.user._id });

      const imageFiles = req.files?.images || [];
      if (imageFiles.length) {
        payload.images = imageFiles.map((f) => f.path);
      }
      const videoFile = req.files?.video?.[0];
      payload.video = videoFile ? videoFile.path : '';

      const colorError = applyColors(payload, req.files);
      if (colorError) return response.badReq(res, { message: colorError });
      if ((!payload.images || !payload.images.length) && payload.colors?.length) {
        payload.images = payload.colors[0].images;
      }

      if (!payload.productType?.trim())
        return response.badReq(res, { message: 'Product type is required' });
      const shippingIssue = shippingDataIssue(payload);
      if (shippingIssue) return response.badReq(res, { message: shippingIssue });
      if (!Array.isArray(payload.images) || payload.images.length < 1) {
        return response.badReq(res, { message: 'At least 1 image is required' });
      }

      if (payload.price !== undefined) {
        payload.finalPrice = calculateFinalPrice(payload.price, payload.discountType, payload.discountValue);
      }

      const product = await Product.create(payload);
      await syncCollectionsOfProduct(product._id, product.collections);
      await product.populate('collections', 'name slug');

      return response.created(res, { message: 'Product created successfully', data: product });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getAll: async (req, res) => {
    try {
      let {
        page = 1,
        limit = 20,
        search,
        category,
        brand,
        status,
        featured,
        minPrice,
        maxPrice,
        sort = '-createdAt',
      } = req.query;

      page = parseInt(page);
      limit = parseInt(limit);
      const skip = (page - 1) * limit;

      const filter = {};

      if (search) {
        filter.$or = [
          { name: { $regex: escapeRegex(search), $options: 'i' } },
          { sku: { $regex: escapeRegex(search), $options: 'i' } },
          { brand: { $regex: escapeRegex(search), $options: 'i' } },
        ];
      }
      if (category) filter.category = category;
      if (brand) filter.brand = { $regex: brand, $options: 'i' };
      if (status) filter.status = status;
      if (featured !== undefined) filter.featured = featured === 'true';
      if (minPrice || maxPrice) {
        filter.finalPrice = {};
        if (minPrice) filter.finalPrice.$gte = Number(minPrice);
        if (maxPrice) filter.finalPrice.$lte = Number(maxPrice);
      }

      const [products, total] = await Promise.all([
        Product.find(filter)
          .populate('collection', 'name')
          .populate('collections', 'name')
          .populate('vendor', 'fullname email')
          .sort(sort)
          .skip(skip)
          .limit(limit),
        Product.countDocuments(filter),
      ]);

      return response.ok(res, {
        data: products,
        pagination: {
          total,
          totalPages: Math.ceil(total / limit),
          currentPage: page,
          limit,
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getById: async (req, res) => {
    try {
      const product = await Product.findById(req.params.id)
        .populate('collection', 'name slug')
        .populate('collections', 'name slug')
        .populate('vendor', 'fullname email');

      if (!product) return response.notFound(res, { message: 'Product not found' });
      return response.ok(res, { data: product });
    } catch (error) {
      return response.error(res, error);
    }
  },

  update: async (req, res) => {
    try {
      const payload = normalizePayload({ ...req.body });

      const existingImages = Array.isArray(payload.existingImages) ? payload.existingImages : [];
      delete payload.existingImages;

      const imageFiles = req.files?.images || [];
      payload.images = [...existingImages, ...imageFiles.map((f) => f.path)];

      const videoFile = req.files?.video?.[0];
      if (videoFile) {
        payload.video = videoFile.path;
      } else if (payload.existingVideo !== undefined) {
        payload.video = payload.existingVideo || '';
      }
      delete payload.existingVideo;

      const colorError = applyColors(payload, req.files);
      if (colorError) return response.badReq(res, { message: colorError });
      if (Array.isArray(payload.images) && !payload.images.length && payload.colors?.length) {
        payload.images = payload.colors[0].images;
      }

      if (Array.isArray(payload.images) && payload.images.length < 1) {
        return response.badReq(res, { message: 'At least 1 image is required' });
      }
      if (payload.productType !== undefined && !String(payload.productType || '').trim()) {
        return response.badReq(res, { message: 'Product type is required' });
      }

      const previous = await Product.findById(req.params.id)
        .select('collections weight dimensions package physicalProduct price discountType discountValue')
        .lean();
      if (!previous) return response.notFound(res, { message: 'Product not found' });

      const price = payload.price !== undefined ? payload.price : previous.price;
      const discountType = payload.discountType !== undefined ? payload.discountType : previous.discountType;
      const discountValue = payload.discountValue !== undefined ? payload.discountValue : previous.discountValue;
      payload.finalPrice = calculateFinalPrice(price, discountType, discountValue);

      if (touchesShippingData(payload)) {
        const shippingIssue = shippingDataIssue({
          weight: payload.weight ?? previous.weight,
          dimensions: { ...previous.dimensions, ...(payload.dimensions || {}) },
          package: { ...previous.package, ...(payload.package || {}) },
          physicalProduct: payload.physicalProduct ?? previous.physicalProduct,
        });
        if (shippingIssue) return response.badReq(res, { message: shippingIssue });
      }

      const product = await Product.findByIdAndUpdate(
        req.params.id,
        { $set: payload },
        { new: true, runValidators: true },
      ).populate('collections', 'name slug');

      if (!product) return response.notFound(res, { message: 'Product not found' });

      if (Array.isArray(payload.collections)) {
        await syncCollectionsOfProduct(product._id, payload.collections, previous.collections);
      }

      return response.ok(res, { message: 'Product updated', data: product });
    } catch (error) {
      return response.error(res, error);
    }
  },

  remove: async (req, res) => {
    try {
      const product = await Product.findByIdAndDelete(req.params.id);
      if (!product) return response.notFound(res, { message: 'Product not found' });

      await detachProduct(product._id);

      return response.ok(res, { message: 'Product deleted' });
    } catch (error) {
      return response.error(res, error);
    }
  },

  updateStock: async (req, res) => {
    try {
      const { stock } = req.body;
      if (stock === undefined) return response.badReq(res, { message: 'Stock value required' });

      const product = await Product.findByIdAndUpdate(
        req.params.id,
        { $set: { stock: Number(stock) } },
        { new: true },
      );

      if (!product) return response.notFound(res, { message: 'Product not found' });
      return response.ok(res, { message: 'Stock updated', data: { stock: product.stock } });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
