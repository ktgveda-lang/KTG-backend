'use strict';
const Coupon = require('@models/Coupon');
const Cart = require('@models/Cart');
const response = require('@responses');

const eligibleAmountFor = (coupon, lines, orderAmount) => {
  const products = (coupon.applicableProducts || []).map(String);
  const categories = (coupon.applicableCategories || []).map(String);
  if (!products.length && !categories.length) return orderAmount;
  if (!Array.isArray(lines)) return 0;
  return lines
    .filter(
      (l) =>
        products.includes(String(l.product)) ||
        (l.collections || []).some((c) => categories.includes(String(c))),
    )
    .reduce((sum, l) => sum + (Number(l.total) || 0), 0);
};

const validateCoupon = async (code, userId, orderAmount, lines) => {
  if (typeof code !== 'string' || !code.trim()) return { valid: false, message: 'Invalid coupon code' };
  const coupon = await Coupon.findOne({ code: code.trim().toUpperCase() });

  if (!coupon) return { valid: false, message: 'Invalid coupon code' };
  if (coupon.status !== 'active') return { valid: false, message: 'Coupon is not active' };

  const now = new Date();
  if (now < coupon.startDate) return { valid: false, message: 'Coupon is not yet active' };
  if (now > coupon.expiryDate) return { valid: false, message: 'Coupon has expired' };

  if (coupon.usageLimit > 0 && coupon.usageCount >= coupon.usageLimit) {
    return { valid: false, message: 'Coupon usage limit reached' };
  }

  if (orderAmount < coupon.minOrderAmount) {
    return {
      valid: false,
      message: `Minimum order amount of $${coupon.minOrderAmount} required`,
    };
  }

  if (userId) {
    const userUsage = coupon.usedBy.filter((u) => String(u.user) === String(userId)).length;
    if (userUsage >= coupon.perUserLimit) {
      return { valid: false, message: 'You have already used this coupon' };
    }
  }

  const eligibleAmount = eligibleAmountFor(coupon, lines, orderAmount);
  const restricted = coupon.applicableProducts?.length || coupon.applicableCategories?.length;
  if (restricted && eligibleAmount <= 0) {
    return { valid: false, message: 'This coupon does not apply to the items in your cart' };
  }

  let discountAmount = 0;
  if (coupon.discountType === 'percentage') {
    discountAmount = (eligibleAmount * coupon.discountValue) / 100;
    if (coupon.maxDiscountAmount) {
      discountAmount = Math.min(discountAmount, coupon.maxDiscountAmount);
    }
  } else {
    discountAmount = coupon.discountValue;
  }

  discountAmount = Math.min(discountAmount, eligibleAmount);

  return { valid: true, coupon, discountAmount: Math.round(discountAmount * 100) / 100 };
};

module.exports = {
  validateCoupon,

  create: async (req, res) => {
    try {
      const payload = { ...req.body, createdBy: req.user._id };
      if (payload.code) payload.code = payload.code.toUpperCase();

      const coupon = await Coupon.create(payload);
      return response.created(res, { message: 'Coupon created', data: coupon });
    } catch (error) {
      if (error.code === 11000) return response.conflict(res, { message: 'Coupon code already exists' });
      return response.error(res, error);
    }
  },

  getAll: async (req, res) => {
    try {
      let { page = 1, limit = 20, status, search, sort = '-createdAt' } = req.query;
      page = parseInt(page);
      limit = parseInt(limit);

      const filter = {};
      if (status) filter.status = status;
      if (search) filter.code = { $regex: search, $options: 'i' };

      const [coupons, total] = await Promise.all([
        Coupon.find(filter)
          .populate('createdBy', 'fullname')
          .sort(sort)
          .skip((page - 1) * limit)
          .limit(limit),
        Coupon.countDocuments(filter),
      ]);

      return response.ok(res, {
        data: coupons,
        pagination: { total, totalPages: Math.ceil(total / limit), currentPage: page, limit },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getById: async (req, res) => {
    try {
      const coupon = await Coupon.findById(req.params.id)
        .populate('applicableProducts', 'name')
        .populate('applicableCategories', 'name');
      if (!coupon) return response.notFound(res, { message: 'Coupon not found' });
      return response.ok(res, { data: coupon });
    } catch (error) {
      return response.error(res, error);
    }
  },

  update: async (req, res) => {
    try {
      const payload = { ...req.body };
      if (payload.code) payload.code = payload.code.toUpperCase();

      const coupon = await Coupon.findByIdAndUpdate(
        req.params.id,
        { $set: payload },
        { new: true, runValidators: true },
      );
      if (!coupon) return response.notFound(res, { message: 'Coupon not found' });
      return response.ok(res, { message: 'Coupon updated', data: coupon });
    } catch (error) {
      return response.error(res, error);
    }
  },

  remove: async (req, res) => {
    try {
      const coupon = await Coupon.findByIdAndDelete(req.params.id);
      if (!coupon) return response.notFound(res, { message: 'Coupon not found' });
      return response.ok(res, { message: 'Coupon deleted' });
    } catch (error) {
      return response.error(res, error);
    }
  },

  validate: async (req, res) => {
    try {
      const { code, orderAmount = 0 } = req.body;
      if (!code || typeof code !== 'string') return response.badReq(res, { message: 'Coupon code required' });

      const result = await validateCoupon(code, req.user?._id || null, Number(orderAmount) || 0, req.body.lines);

      if (!result.valid) return response.badReq(res, { message: result.message });

      return response.ok(res, {
        message: 'Coupon is valid',
        data: {
          code: result.coupon.code,
          discountType: result.coupon.discountType,
          discountValue: result.coupon.discountValue,
          discountAmount: result.discountAmount,
          expiryDate: result.coupon.expiryDate,
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  apply: async (req, res) => {
    try {
      const { code } = req.body;
      if (!code) return response.badReq(res, { message: 'Coupon code required' });

      const cart = await Cart.findOne({ user: req.user._id });
      if (!cart || !cart.items.length) return response.badReq(res, { message: 'Cart is empty' });

      const Product = require('@models/Product');
      const prods = await Product.find({ _id: { $in: cart.items.map((i) => i.product) } })
        .select('collection collections')
        .lean();
      const byId = new Map(prods.map((p) => [String(p._id), p]));
      const lines = cart.items.map((i) => {
        const p = byId.get(String(i.product));
        return {
          product: i.product,
          total: i.total,
          collections: p ? [p.collection, ...(p.collections || [])].filter(Boolean) : [],
        };
      });
      const result = await validateCoupon(code, req.user._id, cart.subtotal, lines);
      if (!result.valid) return response.badReq(res, { message: result.message });

      cart.coupon = result.coupon._id;
      cart.couponCode = result.coupon.code;
      cart.couponDiscount = result.discountAmount;
      await cart.save();

      return response.ok(res, {
        message: `Coupon applied! You save $${result.discountAmount}`,
        data: {
          couponCode: result.coupon.code,
          discountAmount: result.discountAmount,
          subtotal: cart.subtotal,
          total: cart.subtotal - result.discountAmount,
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getAvailable: async (req, res) => {
    try {
      const now = new Date();
      const coupons = await Coupon.find({
        status: 'active',
        startDate: { $lte: now },
        expiryDate: { $gte: now },
        $or: [{ usageLimit: 0 }, { $expr: { $lt: ['$usageCount', '$usageLimit'] } }],
      })
        .select('code description discountType discountValue minOrderAmount maxDiscountAmount expiryDate')
        .sort('-createdAt')
        .limit(20);

      return response.ok(res, { data: coupons });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
