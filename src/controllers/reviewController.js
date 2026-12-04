'use strict';
const mongoose = require('mongoose');
const Review = require('@models/Review');
const Product = require('@models/Product');
const Order = require('@models/Order');
const response = require('@responses');
const { updateProductRating } = require('@lib/productRating');

module.exports = {
  create: async (req, res) => {
    try {
      const { productId, rating, title, comment, orderId, itemIndex } = req.body;

      if (!rating) {
        return response.badReq(res, { message: 'Rating is required' });
      }
      if (!orderId) {
        return response.badReq(res, { message: 'Order ID is required' });
      }

      const order = await Order.findOne({ _id: orderId, user: req.user._id });
      if (!order) {
        return response.badReq(res, { message: 'Order not found' });
      }
      if (['cancelled', 'returned'].includes(order.orderStatus)) {
        return response.badReq(res, {
          message: 'You cannot review products from cancelled or returned orders',
        });
      }

      let resolvedProductId = productId;
      if (!resolvedProductId && itemIndex !== undefined && itemIndex !== '') {
        const idx = parseInt(itemIndex, 10);
        const line = order.items[idx];
        if (line?.product) {
          resolvedProductId = String(line.product);
        }
      }

      if (!resolvedProductId) {
        return response.badReq(res, { message: 'Product ID is required' });
      }

      const inOrder = order.items.some(
        (item) => String(item.product) === String(resolvedProductId),
      );
      if (!inOrder) {
        return response.badReq(res, { message: 'This product is not in your order' });
      }

      const product = await Product.findById(resolvedProductId);
      if (!product) return response.notFound(res, { message: 'Product not found' });

      const exists = await Review.findOne({
        user: req.user._id,
        product: resolvedProductId,
      });
      if (exists) return response.conflict(res, { message: 'You have already reviewed this product' });

      const payload = {
        user: req.user._id,
        product: resolvedProductId,
        order: orderId,
        rating: Number(rating),
        title,
        comment,
      };

      if (req.files?.length) {
        payload.images = req.files.map((f) => f.path);
      }

      const review = await Review.create({ ...payload, status: 'approved' });
      await updateProductRating(resolvedProductId);
      require('@lib/notify').toAdmins({ title: 'New review', message: `${rating}★ review${title ? `: ${String(title).slice(0, 80)}` : ''}`, type: 'system', link: '/products', data: { reviewId: String(review._id), productId: String(resolvedProductId) }, key: `review:${review._id}` });
      return response.created(res, { message: 'Review submitted successfully', data: review });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getPublicReviews: async (req, res) => {
    try {
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 12, 1), 30);
      const reviews = await Review.find({ status: 'approved' })
        .populate('user', 'fullname image')
        .populate('product', 'name slug')
        .sort('-createdAt')
        .limit(limit)
        .lean();

      return response.ok(res, { data: reviews });
    } catch (error) {
      return response.error(res, error);
    }
  },

  adminCreate: async (req, res) => {
    try {
      const {
        reviewerName,
        reviewerRole,
        reviewerPhoto,
        product,
        rating,
        title,
        comment,
        status = 'approved',
      } = req.body;

      if (!String(reviewerName || '').trim()) {
        return response.badReq(res, { message: 'Reviewer name is required' });
      }
      if (!String(comment || '').trim()) {
        return response.badReq(res, { message: 'Review comment is required' });
      }

      const review = await Review.create({
        reviewerName: String(reviewerName).trim(),
        reviewerRole: String(reviewerRole || '').trim(),
        reviewerPhoto: String(reviewerPhoto || '').trim(),
        product: product || undefined,
        isAdminTestimonial: true,
        rating: Math.min(5, Math.max(1, Number(rating) || 5)),
        title: String(title || '').trim(),
        comment: String(comment).trim(),
        status: ['approved', 'pending', 'rejected'].includes(status) ? status : 'approved',
      });

      if (product) await updateProductRating(product);
      return response.created(res, { message: 'Testimonial added', data: review });
    } catch (error) {
      return response.error(res, error);
    }
  },

  adminUpdate: async (req, res) => {
    try {
      const {
        reviewerName,
        reviewerRole,
        reviewerPhoto,
        product,
        rating,
        title,
        comment,
        status,
      } = req.body;

      const update = {};
      if (reviewerName !== undefined) update.reviewerName = String(reviewerName).trim();
      if (reviewerRole !== undefined) update.reviewerRole = String(reviewerRole).trim();
      if (reviewerPhoto !== undefined) update.reviewerPhoto = String(reviewerPhoto).trim();
      if (product !== undefined) update.product = product || null;
      if (rating !== undefined) update.rating = Math.min(5, Math.max(1, Number(rating) || 5));
      if (title !== undefined) update.title = String(title).trim();
      if (comment !== undefined) update.comment = String(comment).trim();
      if (status && ['approved', 'pending', 'rejected'].includes(status)) update.status = status;

      const review = await Review.findByIdAndUpdate(
        req.params.id,
        { $set: update },
        { new: true },
      );
      if (!review) return response.notFound(res, { message: 'Review not found' });

      if (review.product) await updateProductRating(review.product);
      return response.ok(res, { message: 'Testimonial updated', data: review });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getProductReviews: async (req, res) => {
    try {
      let { page = 1, limit = 10, sort = '-createdAt', rating } = req.query;
      page = parseInt(page);
      limit = parseInt(limit);

      const productId = req.params.productId;
      if (!mongoose.Types.ObjectId.isValid(productId)) {
        return response.badReq(res, { message: 'Invalid product ID' });
      }

      const pid = new mongoose.Types.ObjectId(productId);
      const filter = { product: pid, status: 'approved' };
      if (rating) filter.rating = Number(rating);

      await updateProductRating(productId);

      const [reviews, total] = await Promise.all([
        Review.find(filter)
          .populate('user', 'fullname image')
          .sort(sort)
          .skip((page - 1) * limit)
          .limit(limit),
        Review.countDocuments(filter),
      ]);

      const breakdown = await Review.aggregate([
        { $match: { product: pid, status: 'approved' } },
        { $group: { _id: '$rating', count: { $sum: 1 } } },
        { $sort: { _id: -1 } },
      ]);

      return response.ok(res, {
        data: reviews,
        breakdown,
        pagination: { total, totalPages: Math.ceil(total / limit), currentPage: page, limit },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getMyReviews: async (req, res) => {
    try {
      let { page = 1, limit = 10 } = req.query;
      page = parseInt(page);
      limit = parseInt(limit);

      const [reviews, total] = await Promise.all([
        Review.find({ user: req.user._id })
          .populate('product', 'name images slug')
          .sort('-createdAt')
          .skip((page - 1) * limit)
          .limit(limit),
        Review.countDocuments({ user: req.user._id }),
      ]);

      return response.ok(res, {
        data: reviews,
        pagination: { total, totalPages: Math.ceil(total / limit), currentPage: page, limit },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getAllReviews: async (req, res) => {
    try {
      let { page = 1, limit = 20, status, reported, productId, rating, sort = '-createdAt' } = req.query;
      page = parseInt(page);
      limit = parseInt(limit);

      const filter = {};
      if (status) filter.status = status;
      if (reported !== undefined) filter.reported = reported === 'true';
      if (productId) filter.product = productId;
      if (rating) filter.rating = Number(rating);

      const [reviews, total] = await Promise.all([
        Review.find(filter)
          .populate('user', 'fullname email')
          .populate('product', 'name images')
          .sort(sort)
          .skip((page - 1) * limit)
          .limit(limit),
        Review.countDocuments(filter),
      ]);

      return response.ok(res, {
        data: reviews,
        pagination: { total, totalPages: Math.ceil(total / limit), currentPage: page, limit },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  updateStatus: async (req, res) => {
    try {
      const { status } = req.body;
      if (!['approved', 'rejected'].includes(status)) {
        return response.badReq(res, { message: 'Status must be approved or rejected' });
      }

      const review = await Review.findByIdAndUpdate(
        req.params.id,
        { $set: { status } },
        { new: true },
      );
      if (!review) return response.notFound(res, { message: 'Review not found' });

      await updateProductRating(review.product);

      return response.ok(res, { message: `Review ${status}`, data: review });
    } catch (error) {
      return response.error(res, error);
    }
  },

  reportReview: async (req, res) => {
    try {
      const { reason } = req.body;
      const review = await Review.findByIdAndUpdate(
        req.params.id,
        { $set: { reported: true, reportReason: reason } },
        { new: true },
      );
      if (!review) return response.notFound(res, { message: 'Review not found' });
      return response.ok(res, { message: 'Review reported' });
    } catch (error) {
      return response.error(res, error);
    }
  },

  markHelpful: async (req, res) => {
    try {
      const review = await Review.findById(req.params.id);
      if (!review) return response.notFound(res, { message: 'Review not found' });

      const alreadyMarked = review.helpfulBy.some((id) => String(id) === String(req.user._id));
      if (alreadyMarked) {
        review.helpfulBy = review.helpfulBy.filter((id) => String(id) !== String(req.user._id));
        review.helpfulCount = Math.max(0, review.helpfulCount - 1);
      } else {
        review.helpfulBy.push(req.user._id);
        review.helpfulCount += 1;
      }

      await review.save();
      return response.ok(res, {
        message: alreadyMarked ? 'Removed helpful mark' : 'Marked as helpful',
        data: { helpfulCount: review.helpfulCount },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  replyToReview: async (req, res) => {
    try {
      const { comment } = req.body;
      if (!comment) return response.badReq(res, { message: 'Reply comment required' });

      const review = await Review.findByIdAndUpdate(
        req.params.id,
        {
          $set: {
            reply: { comment, repliedAt: new Date(), repliedBy: req.user._id },
          },
        },
        { new: true },
      );
      if (!review) return response.notFound(res, { message: 'Review not found' });
      return response.ok(res, { message: 'Reply added', data: review });
    } catch (error) {
      return response.error(res, error);
    }
  },

  deleteReview: async (req, res) => {
    try {
      const review = await Review.findById(req.params.id);
      if (!review) return response.notFound(res, { message: 'Review not found' });

      const isAdmin = ['admin', 'superadmin'].includes(req.user.role);
      const isOwner = String(review.user) === String(req.user._id);

      if (!isAdmin && !isOwner) {
        return response.unAuthorize(res, { message: 'Access denied' });
      }

      const productId = review.product;
      await review.deleteOne();
      await updateProductRating(productId);

      return response.ok(res, { message: 'Review deleted' });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
