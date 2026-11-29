'use strict';
const mongoose = require('mongoose');
const Order = require('@models/Order');
const Coupon = require('@models/Coupon');
const response = require('@responses');
const { validateCoupon } = require('@controllers/couponController');
const { claimCoupon, releaseCoupon } = require('@lib/coupons');
const { getContact } = require('@lib/siteContact');
const { resolveShipping } = require('@lib/shipping/checkout');
const User = require('@models/User');
const { notifyAdminsNewOrder } = require('@controllers/notificationController');
const customerMail = require('@lib/customerMail');
const Cart = require('@models/Cart');
const { reserveStock, releaseStock } = require('@lib/stock');
const { addressIssue, isEmail } = require('@lib/validators');
const { COUNTRIES } = require('@lib/countries');
const {
  totalsWithShipping,
  getPaymentConfig,
  getShippingCountries,
  FREE_SHIPPING_THRESHOLD,
  TAX_RATE,
} = require('@lib/checkoutConfig');
const {
  ADMIN_ROLES,
  round2,
  priceItems,
  staffName,
} = require('./orderHelpers');

module.exports = {
  checkoutConfig: async (req, res) => {
    try {
      const [payment, shipTo, contact] = await Promise.all([getPaymentConfig(), getShippingCountries(), getContact()]);
      return response.ok(res, {
        data: {
          countries: shipTo.codes.map((code) => ({ code, name: COUNTRIES[code].name })),
          defaultCountry: shipTo.defaultCountry,
          paymentMethods: payment.methods.map(({ id, label, description, clientId, mode }) => ({ id, label, description, clientId, mode })),
          stripePublishableKey: payment.methods.some((m) => m.id === 'stripe') ? payment.publishableKey : '',
          paypalClientId: payment.methods.some((m) => m.id === 'paypal') ? payment.paypalClientId : '',
          paypalMode: payment.paypalMode,
          currency: payment.currency,
          contact: { email: contact.email, phone: contact.phone },
          minimumOrderAmount: payment.minimumOrderAmount,
          freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
          taxRate: TAX_RATE,
          shippingMethods: [],
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  quote: async (req, res) => {
    try {
      const { items, couponCode, shippingMethod } = req.body;
      if (!Array.isArray(items) || !items.length) {
        return response.badReq(res, { message: 'Order items are required' });
      }

      const priced = await priceItems(items);
      if (priced.error) return response.badReq(res, { message: priced.error });

      let discount = 0;
      let appliedCode = null;
      let couponError = null;
      if (typeof couponCode === 'string' && couponCode.trim()) {
        const result = await validateCoupon(couponCode.trim(), req.user?._id || null, priced.subtotal, priced.couponLines);
        if (result.valid) {
          discount = result.discountAmount;
          appliedCode = result.coupon.code;
        } else {
          couponError = result.message;
        }
      }

      const shipping = await resolveShipping({
        items: priced.items,
        parcelLines: priced.parcelLines,
        subtotal: Math.max(priced.subtotal - discount, 0),
        address: req.body.address,
        methodId: shippingMethod,
      });
      const totals = totalsWithShipping({ subtotal: priced.subtotal, discount, shipping: shipping.method?.price || 0 });
      const methods = shipping.methods;

      return response.ok(res, {
        data: {
          subtotal: priced.subtotal,
          discount,
          couponCode: appliedCode,
          couponError,
          shipping: totals.shipping,
          tax: totals.tax,
          total: totals.total,
          shippingMethod: shipping.method?.id || '',
          shippingSource: shipping.source,
          shippingError: shipping.error || null,
          methods,
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  placeOrder: async (req, res) => {
    try {
      const {
        items,
        address,
        paymentMethod,
        coupon,
        couponCode,
        notes,
        shippingMethod,
        deliveryCharge = 0,
        shippingLabel,
        tax = 0,
        guest,
      } = req.body;

      if (!items?.length) return response.badReq(res, { message: 'Order items are required' });
      if (!address) return response.badReq(res, { message: 'Delivery address is required' });
      if (!paymentMethod) return response.badReq(res, { message: 'Payment method is required' });

      const idempotencyKey = String(req.get('Idempotency-Key') || req.body.idempotencyKey || '')
        .trim()
        .slice(0, 80);
      const dedupe = req.user?._id && idempotencyKey ? { user: req.user._id, idempotencyKey } : null;
      if (dedupe) {
        const existing = await Order.findOne(dedupe);
        if (existing) {
          return response.ok(res, { message: 'Order already placed', data: existing, duplicate: true });
        }
      }

      const shipTo = await getShippingCountries();
      const issue = addressIssue(address, shipTo.codes);
      if (issue) return response.badReq(res, { message: issue });
      if (req.user === undefined && !isEmail(guest?.email)) {
        return response.badReq(res, { message: 'Enter a valid email address' });
      }

      const paymentConfig = await getPaymentConfig();
      const chosen = paymentConfig.methods.find(
        (m) => m.id === paymentMethod || m.orderMethod === paymentMethod,
      );
      if (!chosen) {
        return response.badReq(res, { message: 'This payment method is not available right now' });
      }

      const userId = req.user?._id || null;
      const isGuest = !userId;
      const guestContact = isGuest
        ? {
            fullname: String(guest?.fullname || address?.fullname || '').trim(),
            email: String(guest?.email || '').trim().toLowerCase(),
            phone: String(guest?.phone || address?.phone || '').trim(),
          }
        : null;

      if (isGuest && !guestContact.email && !guestContact.phone) {
        return response.badReq(res, {
          message: 'An email or phone number is required to order as a guest',
        });
      }

      const priced = await priceItems(items);
      if (priced.error) return response.badReq(res, { message: priced.error });
      const { items: orderItems, subtotal, stockUpdates, couponLines, parcelLines } = priced;

      let couponId = coupon || undefined;
      let appliedCouponCode = null;
      let couponDiscount = 0;

      const codeToApply =
        typeof couponCode === 'string' && couponCode.trim() ? couponCode.trim() : null;

      if (codeToApply) {
        const result = await validateCoupon(codeToApply, userId, subtotal, couponLines);
        if (!result.valid) return response.badReq(res, { message: result.message });
        couponId = result.coupon._id;
        appliedCouponCode = result.coupon.code;
        couponDiscount = result.discountAmount;
      } else if (couponId) {
        const existing = await Coupon.findById(couponId);
        if (!existing) return response.badReq(res, { message: 'Invalid coupon' });
        const result = await validateCoupon(existing.code, userId, subtotal, couponLines);
        if (!result.valid) return response.badReq(res, { message: result.message });
        couponId = result.coupon._id;
        appliedCouponCode = result.coupon.code;
        couponDiscount = result.discountAmount;
      }

      let shippingCharge = Number(deliveryCharge) || 0;
      let taxAmount = Number(tax) || 0;
      let label = shippingLabel;
      let shippingQuoteMeta;
      {
        const shipping = await resolveShipping({
          items: orderItems,
          parcelLines,
          subtotal: Math.max(subtotal - couponDiscount, 0),
          address,
          methodId: shippingMethod,
          quote: req.body.shippingQuote,
          strict: true,
        });
        if (shipping.error || !shipping.method) return response.badReq(res, { message: shipping.error || 'Please choose a shipping method' });
        const totals = totalsWithShipping({ subtotal, discount: couponDiscount, shipping: shipping.method.price });
        shippingCharge = totals.shipping;
        taxAmount = totals.tax;
        label = shipping.method.name;
        if (shipping.source === 'usps' || shipping.source === 'ups') {
          const { weightOz, lengthIn, widthIn, heightIn } = shipping.parcel;
          shippingQuoteMeta = { provider: shipping.source, service: shipping.service, charged: shipping.method.price, weightOz, lengthIn, widthIn, heightIn, destZip: String(address.pincode || address.zip || '').slice(0, 5) };
        }
      }

      const totalAmount = Math.max(0, round2(subtotal + shippingCharge + taxAmount - couponDiscount));
      if (paymentConfig.minimumOrderAmount > 0 && subtotal < paymentConfig.minimumOrderAmount) {
        return response.badReq(res, {
          message: `The minimum order amount is ${paymentConfig.minimumOrderAmount}`,
        });
      }

      if (couponId) {
        const claimed = await claimCoupon(couponId, userId);
        if (!claimed) {
          return response.badReq(res, { message: 'This coupon is no longer available (usage limit reached or already used)' });
        }
      }

      const reservation = await reserveStock(stockUpdates);
      if (!reservation.ok) {
        if (couponId) await releaseCoupon(couponId, userId);
        return response.badReq(res, {
          message: 'Sorry — one of the items just sold out. Please review your cart.',
        });
      }

      let order;
      try {
        order = await Order.create({
          user: userId,
          idempotencyKey: dedupe ? idempotencyKey : undefined,
          isGuest,
          guest: guestContact || undefined,
          items: orderItems,
          address,
          paymentMethod: chosen.orderMethod,
          coupon: couponId,
          couponCode: appliedCouponCode || undefined,
          couponDiscount,
          subtotal,
          deliveryCharge: shippingCharge,
          shippingLabel: label,
          shippingQuote: shippingQuoteMeta,
          tax: taxAmount,
          totalAmount,
          notes,
          market: address?.country,
          statusHistory: [{ status: 'placed', updatedBy: userId || undefined }],
          timeline: [
            {
              kind: 'event',
              message: isGuest ? 'Order placed by a guest' : 'Order placed by the customer',
              author: userId || undefined,
              authorName: isGuest
                ? guestContact.fullname || guestContact.email || 'Guest'
                : staffName(req.user),
            },
          ],
        });
      } catch (createError) {
        await releaseStock(reservation.reserved);
        if (couponId) await releaseCoupon(couponId, userId);
        if (createError?.code === 11000 && dedupe) {
          const winner = await Order.findOne(dedupe);
          if (winner) {
            return response.ok(res, { message: 'Order already placed', data: winner, duplicate: true });
          }
        }
        throw createError;
      }

      if (userId) {
        await Cart.updateOne(
          { user: userId },
          { $set: { items: [], coupon: null, couponCode: null, couponDiscount: 0, subtotal: 0 } },
        ).catch((err) => console.error('Cart clear failed:', err?.message || err));
      }

      const notifyCustomer = userId
        ? User.findById(userId).select('fullname email')
        : Promise.resolve({
            fullname: guestContact.fullname || 'A guest',
            email: guestContact.email,
          });

      notifyCustomer
        .then((customer) => notifyAdminsNewOrder(order, customer))
        .catch((err) => console.error('Admin order notification failed:', err?.message || err));

      customerMail.orderPlaced(order._id);
      customerMail.adminNewOrder(order._id);

      return response.created(res, { message: 'Order placed successfully', data: order });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getMyOrders: async (req, res) => {
    try {
      let { page = 1, limit = 10, orderStatus } = req.query;
      page = parseInt(page);
      limit = parseInt(limit);

      const filter = { user: req.user._id };
      if (orderStatus) filter.orderStatus = orderStatus;

      const [orders, total] = await Promise.all([
        Order.find(filter)
          .sort('-createdAt')
          .skip((page - 1) * limit)
          .limit(limit),
        Order.countDocuments(filter),
      ]);

      return response.ok(res, {
        data: orders,
        pagination: { total, totalPages: Math.ceil(total / limit), currentPage: page, limit },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getOrderById: async (req, res) => {
    try {
      const order = await Order.findById(req.params.id)
        .populate('user', 'fullname email phone')
        .populate('updatedBy', 'fullname email');

      if (!order) return response.notFound(res, { message: 'Order not found' });

      const isAdmin = ADMIN_ROLES.includes(req.user.role);
      const orderUserId = order.user?._id || order.user;
      if (!isAdmin && String(orderUserId) !== String(req.user._id)) {
        return response.notFound(res, { message: 'Order not found' });
      }

      const rawProductRefs = order.items.map((item) =>
        item.product?._id ? item.product._id : item.product,
      );

      await order.populate('items.product', 'name images slug');

      const data = order.toObject();
      data.items = (data.items || []).map((item, index) => {
        const rawRef = rawProductRefs[index];
        const productId =
          item.product?._id?.toString?.() ||
          (rawRef && typeof rawRef !== 'object' ? String(rawRef) : null) ||
          item.product?._id?.toString() ||
          null;

        return {
          ...item,
          productId,
          productSlug:
            item.product?.slug ||
            item.productSlug ||
            null,
        };
      });

      if (isAdmin && orderUserId) {
        const [stats] = await Order.aggregate([
          { $match: { user: new mongoose.Types.ObjectId(String(orderUserId)) } },
          {
            $group: {
              _id: null,
              orders: { $sum: 1 },
              totalSpent: { $sum: '$totalAmount' },
            },
          },
        ]);
        data.customerStats = {
          orders: stats?.orders || 0,
          totalSpent: stats?.totalSpent || 0,
        };
      }

      return response.ok(res, { data });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
