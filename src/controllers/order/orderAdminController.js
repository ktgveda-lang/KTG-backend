'use strict';
const Order = require('@models/Order');
const Product = require('@models/Product');
const response = require('@responses');
const {
  staffName,
  logEvent,
  releaseOrderHold,
  syncHoldForStatusChange,
  manualPaymentStatusError,
  emailStatusChange,
} = require('./orderHelpers');

module.exports = {
  getAllOrders: async (req, res) => {
    try {
      let {
        page = 1,
        limit = 20,
        orderStatus,
        paymentStatus,
        paymentMethod,
        search,
        startDate,
        endDate,
        sort = '-createdAt',
      } = req.query;
      page = parseInt(page);
      limit = parseInt(limit);

      const filter = {};
      if (orderStatus) filter.orderStatus = orderStatus;
      if (paymentStatus) filter.paymentStatus = paymentStatus;
      if (paymentMethod) filter.paymentMethod = paymentMethod;
      if (search) {
        filter.$or = [{ orderNumber: { $regex: search, $options: 'i' } }];
      }
      if (startDate || endDate) {
        filter.createdAt = {};
        if (startDate) filter.createdAt.$gte = new Date(startDate);
        if (endDate) filter.createdAt.$lte = new Date(endDate);
      }

      const [orders, total] = await Promise.all([
        Order.find(filter)
          .populate('user', 'fullname email phone')
          .sort(sort)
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

  updateStatus: async (req, res) => {
    try {
      const {
        orderStatus,
        paymentStatus,
        note,
        notes,
        trackingNumber,
        trackingPartner,
        trackingUrl,
      } = req.body;

      const order = await Order.findById(req.params.id);
      if (!order) return response.notFound(res, { message: 'Order not found' });
      const statusBefore = order.orderStatus;

      if (orderStatus && orderStatus !== order.orderStatus) {
        const holdError = await syncHoldForStatusChange(order, orderStatus);
        if (holdError) return response.badReq(res, { message: holdError });
        order.orderStatus = orderStatus;
        order.statusHistory.push({ status: orderStatus, note, updatedBy: req.user._id });
        logEvent(order, `Order marked as ${orderStatus} by ${staffName(req.user)}`, req.user);
        if (orderStatus === 'delivered') order.deliveredAt = new Date();
        if (orderStatus === 'cancelled') order.cancelledAt = new Date();
      }

      const paymentStatusError = manualPaymentStatusError(order, paymentStatus);
      if (paymentStatusError) return response.badReq(res, { message: paymentStatusError });
      if (paymentStatus && paymentStatus !== order.paymentStatus) {
        logEvent(order, `Payment marked as ${paymentStatus} by ${staffName(req.user)}`, req.user);
        order.paymentStatus = paymentStatus;
      }

      if (notes !== undefined) {
        order.notes = typeof notes === 'string' ? notes.trim() : '';
      }

      if (trackingNumber) {
        order.tracking = {
          trackingNumber,
          partner: trackingPartner,
          url: trackingUrl,
        };
      }

      const statusChangedTo = orderStatus && orderStatus !== statusBefore ? orderStatus : null;
      order.updatedBy = req.user._id;
      await order.save();

      emailStatusChange(order, statusChangedTo, note);
      return response.ok(res, { message: 'Order updated', data: order });
    } catch (error) {
      return response.error(res, error);
    }
  },

  updateNotes: async (req, res) => {
    try {
      const { notes } = req.body;

      if (typeof notes !== 'string')
        return response.badReq(res, { message: 'Notes must be a string' });

      const order = await Order.findById(req.params.id);
      if (!order) return response.notFound(res, { message: 'Order not found' });

      order.notes = notes.trim();
      await order.save();

      return response.ok(res, { message: 'Notes updated', data: order });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getOrderStats: async (req, res) => {
    try {
      const { range = 'today' } = req.query;
      let startDate, endDate = new Date();

      switch (range) {
        case 'week':
          startDate = new Date();
          startDate.setDate(startDate.getDate() - startDate.getDay());
          startDate.setHours(0, 0, 0, 0);
          break;
        case 'month':
          startDate = new Date();
          startDate.setDate(1);
          startDate.setHours(0, 0, 0, 0);
          break;
        case 'all':
          startDate = new Date(0);
          break;
        case 'today':
        default:
          startDate = new Date();
          startDate.setHours(0, 0, 0, 0);
          break;
      }

      endDate.setHours(23, 59, 59, 999);

      console.log('[getOrderStats] Query params:', { range, startDate, endDate });

      const orders = await Order.find({
        createdAt: { $gte: startDate, $lte: endDate }
      }).lean();

      console.log('[getOrderStats] Found orders:', orders.length);
      if (orders.length > 0) {
        console.log('[getOrderStats] Sample order:', JSON.stringify(orders[0], null, 2));
      }

      const totalOrders = orders.length;
      const totalItems = orders.reduce((sum, o) => {
        const itemCount = o.itemCount ?? o.items?.length ?? 0;
        return sum + itemCount;
      }, 0);

      const returns = orders
        .filter(o => o.paymentStatus === 'refunded' || o.orderStatus === 'returned')
        .reduce((sum, o) => sum + (o.totalAmount || 0), 0);

      const fulfilled = orders.filter(
        o => o.orderStatus === 'delivered' || o.fulfillmentStatus === 'fulfilled'
      ).length;

      console.log('[getOrderStats] Calculated:', { totalOrders, totalItems, returns, fulfilled });

      return response.ok(res, {
        data: {
          orders: totalOrders,
          itemsOrdered: totalItems,
          returns: returns || 0,
          fulfilled,
        },
      });
    } catch (error) {
      console.error('[getOrderStats] Error:', error);
      return response.error(res, error);
    }
  },

  getStats: async (req, res) => {
    try {
      const stats = await Order.aggregate([
        {
          $group: {
            _id: '$orderStatus',
            count: { $sum: 1 },
            revenue: { $sum: '$totalAmount' },
          },
        },
      ]);

      const total = await Order.countDocuments();
      const totalRevenue = await Order.aggregate([
        { $match: { paymentStatus: 'paid' } },
        { $group: { _id: null, total: { $sum: '$totalAmount' } } },
      ]);

      return response.ok(res, {
        data: {
          byStatus: stats,
          total,
          totalRevenue: totalRevenue[0]?.total || 0,
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  duplicateOrder: async (req, res) => {
    try {
      const source = await Order.findById(req.params.id);
      if (!source) return response.notFound(res, { message: 'Order not found' });

      for (const item of source.items) {
        if (!item.product) continue;
        const product = await Product.findById(item.product).select('name stock');
        if (product && product.stock < item.quantity) {
          return response.badReq(res, { message: `Insufficient stock for: ${product.name}` });
        }
      }

      await Promise.all(
        source.items
          .filter((item) => item.product)
          .map((item) =>
            Product.findByIdAndUpdate(item.product, { $inc: { stock: -item.quantity } }),
          ),
      );

      const copy = source.toObject();
      const dropped = [
        '_id',
        '__v',
        'orderNumber',
        'createdAt',
        'updatedAt',
        'paymentId',
        'invoice',
        'invoiceSentAt',
        'invoiceSentTo',
        'invoiceOptions',
        'cancelledAt',
        'deliveredAt',
        'returnRequest',
      ];
      for (const key of dropped) delete copy[key];

      const order = await Order.create({
        ...copy,
        orderStatus: 'placed',
        paymentStatus: 'pending',
        statusHistory: [{ status: 'placed', updatedBy: req.user._id }],
        timeline: [
          {
            kind: 'event',
            message: `${staffName(req.user)} duplicated order ${source.orderNumber}`,
            author: req.user._id,
            authorName: staffName(req.user),
          },
        ],
        updatedBy: req.user._id,
      });

      return response.created(res, { message: 'Order duplicated', data: order });
    } catch (error) {
      return response.error(res, error);
    }
  },

  addComment: async (req, res) => {
    try {
      const message = String(req.body.message || '').trim();
      if (!message) return response.badReq(res, { message: 'A comment cannot be empty' });

      const order = await Order.findById(req.params.id);
      if (!order) return response.notFound(res, { message: 'Order not found' });

      order.timeline.push({
        kind: 'comment',
        message,
        author: req.user._id,
        authorName: staffName(req.user),
      });
      await order.save();

      return response.created(res, {
        message: 'Comment added',
        data: order.timeline[order.timeline.length - 1],
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  removeComment: async (req, res) => {
    try {
      const order = await Order.findById(req.params.id);
      if (!order) return response.notFound(res, { message: 'Order not found' });

      const entry = order.timeline.id(req.params.entryId);
      if (!entry) return response.notFound(res, { message: 'Timeline entry not found' });
      if (entry.kind !== 'comment') {
        return response.badReq(res, { message: 'Only comments can be deleted' });
      }

      entry.deleteOne();
      await order.save();

      return response.ok(res, { message: 'Comment deleted', data: order.timeline });
    } catch (error) {
      return response.error(res, error);
    }
  },

  removeOrder: async (req, res) => {
    try {
      const order = await Order.findById(req.params.id);
      if (!order) return response.notFound(res, { message: 'Order not found' });

      if (order.orderStatus !== 'cancelled') await releaseOrderHold(order);

      await order.deleteOne();
      return response.ok(res, { message: 'Order deleted', data: { _id: req.params.id } });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
