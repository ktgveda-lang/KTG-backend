'use strict';
const mongoose = require('mongoose');
const log = require('@utils/paymentLog');

const ADMIN_ROLES = ['admin', 'superadmin', 'manager'];
const ready = () => mongoose.connection.readyState === 1;

async function toUser(userId, { title, message, type = 'system', link, data, key }) {
  try {
    if (!userId || !ready()) return false;
    const Notification = require('@models/Notification');
    if (key && (await Notification.exists({ user: userId, 'data.key': key }))) return false;
    await Notification.create({ user: userId, title, message, type, channel: 'in_app', link, data: { ...(data || {}), ...(key ? { key } : {}) } });
    return true;
  } catch (error) {
    log.warn('notification failed', { title, error: error.message });
    return false;
  }
}

async function toAdmins({ title, message, type = 'system', link, data, key }) {
  try {
    if (!ready()) return 0;
    const User = require('@models/User');
    const admins = await User.find({ role: { $in: ADMIN_ROLES } }).select('_id').lean();
    let sent = 0;
    for (const a of admins) if (await toUser(a._id, { title, message, type, link, data, key })) sent += 1;
    return sent;
  } catch (error) {
    log.warn('admin notification failed', { title, error: error.message });
    return 0;
  }
}

const later = (job) => {
  Promise.resolve().then(job).catch(() => {});
};

const orderRef = (order) => `#${order?.orderNumber || String(order?._id || '').slice(-6)}`;
const orderLink = (order) => (order?._id ? `/orders/${order._id}` : '/orders');
const orderData = (order) => ({ orderId: String(order?._id), orderNumber: order?.orderNumber });
const userIdOf = (order) => order?.user?._id || order?.user || null;

module.exports = { later, toUser, toAdmins, orderRef, orderLink, orderData, userIdOf, ADMIN_ROLES };
