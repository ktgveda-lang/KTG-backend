'use strict';
const Notification = require('@models/Notification');
const User = require('@models/User');
const response = require('@responses');

const sendToUser = async ({ userId, title, message, type, channel, link, image, data, createdBy }) => {
  return Notification.create({
    user: userId,
    title,
    message,
    type: type || 'system',
    channel: channel || 'in_app',
    link,
    image,
    data,
    createdBy,
  });
};

module.exports = {
  send: async (req, res) => {
    try {
      const { userId, title, message, type, channel, link, image, data } = req.body;

      if (!userId || !title || !message) {
        return response.badReq(res, { message: 'userId, title and message are required' });
      }

      const user = await User.findById(userId);
      if (!user) return response.notFound(res, { message: 'User not found' });

      const notification = await sendToUser({
        userId,
        title,
        message,
        type,
        channel,
        link,
        image,
        data,
        createdBy: req.user._id,
      });

      return response.created(res, { message: 'Notification sent', data: notification });
    } catch (error) {
      return response.error(res, error);
    }
  },

  broadcast: async (req, res) => {
    try {
      const { title, message, type, channel, link, image, data, role } = req.body;

      if (!title || !message) {
        return response.badReq(res, { message: 'Title and message are required' });
      }

      const filter = {};
      if (role) filter.role = role;

      const users = await User.find(filter).select('_id');
      if (!users.length) return response.badReq(res, { message: 'No users found' });

      const notifications = users.map((u) => ({
        user: u._id,
        title,
        message,
        type: type || 'system',
        channel: channel || 'in_app',
        link,
        image,
        data,
        isBroadcast: true,
        createdBy: req.user._id,
      }));

      await Notification.insertMany(notifications);

      return response.ok(res, {
        message: `Notification broadcast to ${users.length} users`,
        data: { count: users.length },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getAll: async (req, res) => {
    try {
      let { page = 1, limit = 20, type, channel, isBroadcast, userId, sort = '-createdAt' } = req.query;
      page = parseInt(page);
      limit = parseInt(limit);

      const filter = {};
      if (type) filter.type = type;
      if (channel) filter.channel = channel;
      if (isBroadcast !== undefined) filter.isBroadcast = isBroadcast === 'true';
      if (userId) filter.user = userId;

      const [notifications, total] = await Promise.all([
        Notification.find(filter)
          .populate('user', 'fullname email')
          .populate('createdBy', 'fullname')
          .sort(sort)
          .skip((page - 1) * limit)
          .limit(limit),
        Notification.countDocuments(filter),
      ]);

      return response.ok(res, {
        data: notifications,
        pagination: { total, totalPages: Math.ceil(total / limit), currentPage: page, limit },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getMyNotifications: async (req, res) => {
    try {
      let { page = 1, limit = 20, type, isRead } = req.query;
      page = parseInt(page);
      limit = parseInt(limit);

      const filter = { user: req.user._id };
      if (type) filter.type = type;
      if (isRead !== undefined) filter.isRead = isRead === 'true';

      const [notifications, total, unreadCount] = await Promise.all([
        Notification.find(filter)
          .sort('-createdAt')
          .skip((page - 1) * limit)
          .limit(limit),
        Notification.countDocuments(filter),
        Notification.countDocuments({ user: req.user._id, isRead: false }),
      ]);

      return response.ok(res, {
        data: notifications,
        unreadCount,
        pagination: { total, totalPages: Math.ceil(total / limit), currentPage: page, limit },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getUnreadCount: async (req, res) => {
    try {
      const count = await Notification.countDocuments({ user: req.user._id, isRead: false });
      return response.ok(res, { data: { unreadCount: count } });
    } catch (error) {
      return response.error(res, error);
    }
  },

  markAsRead: async (req, res) => {
    try {
      const notification = await Notification.findOneAndUpdate(
        { _id: req.params.id, user: req.user._id },
        { $set: { isRead: true, readAt: new Date() } },
        { new: true },
      );
      if (!notification) return response.notFound(res, { message: 'Notification not found' });
      return response.ok(res, { message: 'Marked as read', data: notification });
    } catch (error) {
      return response.error(res, error);
    }
  },

  markAllRead: async (req, res) => {
    try {
      const result = await Notification.updateMany(
        { user: req.user._id, isRead: false },
        { $set: { isRead: true, readAt: new Date() } },
      );
      return response.ok(res, {
        message: 'All notifications marked as read',
        data: { updated: result.modifiedCount },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  deleteNotification: async (req, res) => {
    try {
      const notification = await Notification.findOneAndDelete({
        _id: req.params.id,
        user: req.user._id,
      });
      if (!notification) return response.notFound(res, { message: 'Notification not found' });
      return response.ok(res, { message: 'Notification deleted' });
    } catch (error) {
      return response.error(res, error);
    }
  },

  clearAll: async (req, res) => {
    try {
      await Notification.deleteMany({ user: req.user._id });
      return response.ok(res, { message: 'All notifications cleared' });
    } catch (error) {
      return response.error(res, error);
    }
  },
};

const notifyAdminsNewOrder = async (order, customer) => {
  const admins = await User.find({ role: 'admin' }).select('_id');
  if (!admins.length || !order) return;

  const orderLabel = order.orderNumber || String(order._id).slice(-6);
  const customerName = customer?.fullname || 'A customer';
  const total = Number(order.totalAmount || 0).toFixed(2);

  const docs = admins.map((admin) => ({
    user: admin._id,
    title: 'New order placed',
    message: `${customerName} placed order #${orderLabel} for $${total}.`,
    type: 'order',
    channel: 'in_app',
    link: '/orders',
    data: {
      orderId: String(order._id),
      orderNumber: order.orderNumber,
    },
    isRead: false,
  }));

  await Notification.insertMany(docs);
};

module.exports.sendToUser = sendToUser;
module.exports.notifyAdminsNewOrder = notifyAdminsNewOrder;
