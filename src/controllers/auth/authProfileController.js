'use strict';
const mongoose = require('mongoose');
const { passwordIssue } = require('@lib/validators');
const User = require('@models/User');
const Order = require('@models/Order');
const Address = require('@models/Address');
const Review = require('@models/Review');
const FaqQuestion = require('@models/FaqQuestion');
const Verification = require('@models/verification');
const bcrypt = require('bcryptjs');
const response = require('@responses');
const userHelper = require('../../helper/user');
const { sendOtpEmail } = require('@services/emailService');
const { maskEmail, generateOtp } = require('./authHelpers');

module.exports = {
  myProfile: async (req, res) => {
    try {
      const user = await User.findById(req.user._id).select('-password');
      return response.ok(res, { data: user });
    } catch (error) {
      return response.error(res, error);
    }
  },

  updateProfile: async (req, res) => {
    try {
      const { fullname, phone } = req.body;
      const update = {};
      if (fullname !== undefined) {
        if (String(fullname).trim().length < 2) {
          return response.badReq(res, { message: 'Enter your full name' });
        }
        update.fullname = String(fullname).trim();
      }
      if (phone) {
        if (!/^[+\d\s()-]{7,20}$/.test(String(phone).trim())) {
          return response.badReq(res, { message: 'Enter a valid phone number' });
        }
        update.phone = String(phone).trim();
      }
      if (req.file) update.image = req.file.path;

      const user = await User.findByIdAndUpdate(req.user._id, update, { new: true }).select(
        '-password',
      );
      return response.ok(res, { message: 'Profile updated', data: user });
    } catch (error) {
      return response.error(res, error);
    }
  },

  updatePassword: async (req, res) => {
    try {
      const { currentPassword, newPassword } = req.body;
      if (!currentPassword || !newPassword) {
        return response.badReq(res, { message: 'Current and new password are required' });
      }
      const weakNew = passwordIssue(newPassword);
      if (weakNew) return response.badReq(res, { message: weakNew });
      if (newPassword === currentPassword) {
        return response.badReq(res, { message: 'Choose a password different from your current one' });
      }

      const user = await User.findById(req.user._id);
      if (!user) return response.notFound(res, { message: 'User not found' });

      const isMatch = await user.comparePassword(currentPassword);
      if (!isMatch) {
        return response.badReq(res, { message: 'Current password is incorrect' });
      }

      user.password = await bcrypt.hash(newPassword, 12);
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      await user.save();

      return response.ok(res, { message: 'Password updated successfully' });
    } catch (error) {
      return response.error(res, error);
    }
  },

  requestPasswordChangeOtp: async (req, res) => {
    try {
      const { currentPassword, newPassword } = req.body;
      if (!currentPassword || !newPassword) {
        return response.badReq(res, { message: 'Current and new password are required' });
      }
      const weakNew = passwordIssue(newPassword);
      if (weakNew) return response.badReq(res, { message: weakNew });
      if (newPassword === currentPassword) {
        return response.badReq(res, { message: 'Choose a password different from your current one' });
      }

      const user = await User.findById(req.user._id);
      if (!user) return response.notFound(res, { message: 'User not found' });

      const isMatch = await user.comparePassword(currentPassword);
      if (!isMatch) {
        return response.badReq(res, { message: 'Current password is incorrect' });
      }

      await Verification.deleteMany({ user: String(user._id), purpose: 'password_change' });
      const otp = generateOtp();
      console.log(`\n🔑 Password Change OTP for ${user.email}: ${otp}\n`);

      const ver = await Verification.create({
        user: String(user._id),
        otp,
        purpose: 'password_change',
        expiration_at: new Date(Date.now() + 5 * 60 * 1000),
      });

      if (process.env.SMTP_USER && process.env.SMTP_PASS) {
        try {
          await sendOtpEmail({ email: user.email, name: user.fullname, otp, purpose: 'reset' });
        } catch (mailErr) {
          console.error('Password change OTP email failed:', mailErr);
          await Verification.deleteOne({ _id: ver._id });
          return response.error(res, { message: mailErr?.message || 'Failed to send verification code.' });
        }
      }

      const token = await userHelper.encode(ver._id);
      return response.ok(res, {
        message: 'Verification OTP sent to your email',
        token,
        email: maskEmail(user.email),
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  verifyPasswordChangeOtp: async (req, res) => {
    try {
      const { currentPassword, newPassword, otp, token } = req.body;
      if (!currentPassword || !newPassword || !otp || !token) {
        return response.badReq(res, { message: 'Current password, new password, OTP, and token are required' });
      }
      const weakNew = passwordIssue(newPassword);
      if (weakNew) return response.badReq(res, { message: weakNew });
      if (newPassword === currentPassword) {
        return response.badReq(res, { message: 'Choose a password different from your current one' });
      }

      const user = await User.findById(req.user._id);
      if (!user) return response.notFound(res, { message: 'User not found' });

      const isMatch = await user.comparePassword(currentPassword);
      if (!isMatch) {
        return response.badReq(res, { message: 'Current password is incorrect' });
      }

      const verId = await userHelper.decode(token);
      if (!verId) return response.badReq(res, { message: 'Invalid or expired verification session' });

      const ver = await Verification.findById(verId);
      if (!ver || ver.purpose !== 'password_change' || String(ver.user) !== String(user._id)) {
        return response.badReq(res, { message: 'Invalid verification session' });
      }
      if (ver.expiration_at < new Date()) {
        return response.badReq(res, { message: 'OTP expired. Request a new code.' });
      }
      if (ver.verified) {
        return response.badReq(res, { message: 'OTP already used' });
      }
      if ((ver.attempts || 0) >= 5) {
        return response.badReq(res, { message: 'Too many attempts. Request a new OTP.' });
      }

      if (String(ver.otp) !== String(otp).trim()) {
        ver.attempts = (ver.attempts || 0) + 1;
        await ver.save();
        return response.badReq(res, { message: 'Invalid OTP' });
      }

      ver.verified = true;
      await ver.save();
      await Verification.deleteMany({ user: String(user._id), purpose: 'password_change' });

      user.password = await bcrypt.hash(newPassword, 12);
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      await user.save();

      return response.ok(res, { message: 'Password updated successfully' });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getAllUsers: async (req, res) => {
    try {
      let {
        page = 1,
        limit = 20,
        role,
        search,
        status,
        dateFrom,
        dateTo,
        sortBy = 'createdAt',
        sortOrder = 'desc',
      } = req.query;
      page = Math.max(1, parseInt(page, 10) || 1);
      limit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

      const filter = {};
      if (role) filter.role = role;
      if (status && ['active', 'deactivated', 'suspended'].includes(status)) {
        filter.status = status;
      }
      if (dateFrom || dateTo) {
        filter.createdAt = {};
        if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
        if (dateTo) {
          const end = new Date(dateTo);
          end.setHours(23, 59, 59, 999);
          filter.createdAt.$lte = end;
        }
      }
      if (search) {
        const safe = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
          { fullname: { $regex: safe, $options: 'i' } },
          { email: { $regex: safe, $options: 'i' } },
          { phone: { $regex: safe, $options: 'i' } },
        ];
      }

      const allowedSorts = ['createdAt', 'fullname', 'email', 'status', 'lastLogin'];
      const sortField = allowedSorts.includes(sortBy) ? sortBy : 'createdAt';
      const sortDir = sortOrder === 'asc' ? 1 : -1;

      const [users, total] = await Promise.all([
        User.find(filter)
          .select('-password')
          .sort({ [sortField]: sortDir })
          .skip((page - 1) * limit)
          .limit(limit),
        User.countDocuments(filter),
      ]);

      const userIds = users.map((u) => u._id);
      const ordersStats = userIds.length
        ? await Order.aggregate([
            { $match: { user: { $in: userIds } } },
            {
              $group: {
                _id: '$user',
                ordersCount: { $sum: 1 },
                totalSpent: { $sum: '$totalAmount' },
                lastOrderDate: { $max: '$createdAt' },
                latestAddress: { $last: '$address' },
              },
            },
          ])
        : [];
      const statsMap = new Map();
      ordersStats.forEach((s) => statsMap.set(String(s._id), s));

      const enriched = users.map((u) => {
        const obj = u.toObject ? u.toObject() : { ...u };
        const s = statsMap.get(String(u._id)) || {};
        obj.ordersCount = s.ordersCount || 0;
        obj.totalSpent = Math.round((s.totalSpent || 0) * 100) / 100;
        obj.lastOrderDate = s.lastOrderDate || null;
        obj.city = s.latestAddress?.city || '';
        obj.state = s.latestAddress?.state || '';
        obj.country = s.latestAddress?.country || '';
        return obj;
      });

      return response.ok(res, {
        data: enriched,
        pagination: { total, totalPages: Math.ceil(total / limit), currentPage: page, limit },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getUserById: async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return response.badReq(res, { message: 'Invalid customer ID' });
      }
      const user = await User.findById(req.params.id).select('-password');
      if (!user) return response.notFound(res, { message: 'User not found' });

      const [orders, addresses, reviews, enquiries] = await Promise.all([
        Order.find({ user: user._id })
          .sort('-createdAt')
          .select('orderNumber items totalAmount paymentStatus orderStatus paymentMethod createdAt address'),
        Address.find({ user: user._id }).sort('-isDefault -createdAt'),
        Review.find({ user: user._id })
          .populate('product', 'name slug')
          .sort('-createdAt'),
        FaqQuestion.find({ $or: [{ user: user._id }, { email: user.email }] }).sort('-createdAt'),
      ]);

      const totalSpent = orders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
      const ordersCount = orders.length;
      const completedOrdersCount = orders.filter((o) =>
        ['delivered', 'completed'].includes(String(o.orderStatus || '').toLowerCase()),
      ).length;
      const pendingOrdersCount = orders.filter((o) =>
        ['pending', 'processing'].includes(String(o.orderStatus || '').toLowerCase()),
      ).length;
      const cancelledOrdersCount = orders.filter(
        (o) => String(o.orderStatus || '').toLowerCase() === 'cancelled',
      ).length;
      const avgOrderValue = ordersCount > 0 ? Math.round((totalSpent / ordersCount) * 100) / 100 : 0;

      const userObj = user.toObject ? user.toObject() : { ...user };
      userObj.ordersCount = ordersCount;
      userObj.totalSpent = Math.round(totalSpent * 100) / 100;
      userObj.avgOrderValue = avgOrderValue;
      userObj.addresses = addresses;
      userObj.defaultAddress = addresses[0] || orders.find((o) => o.address?.line1)?.address || null;
      userObj.orders = orders;
      userObj.reviews = reviews;
      userObj.enquiries = enquiries;
      userObj.stats = {
        ordersCount,
        completedOrdersCount,
        pendingOrdersCount,
        cancelledOrdersCount,
        totalSpent: Math.round(totalSpent * 100) / 100,
        avgOrderValue,
      };

      return response.ok(res, { data: userObj });
    } catch (error) {
      return response.error(res, error);
    }
  },

  updateUserByAdmin: async (req, res) => {
    try {
      const { fullname, phone } = req.body;
      const updates = {};
      if (typeof fullname === 'string') {
        const trimmed = fullname.trim();
        if (trimmed.length < 2) {
          return response.badReq(res, { message: 'Full name must be at least 2 characters' });
        }
        updates.fullname = trimmed;
      }
      if (typeof phone === 'string') {
        updates.phone = phone.trim();
      }

      const user = await User.findByIdAndUpdate(req.params.id, updates, { new: true }).select('-password');
      if (!user) return response.notFound(res, { message: 'User not found' });

      return response.ok(res, { message: 'Customer details updated', data: user });
    } catch (error) {
      return response.error(res, error);
    }
  },

  deleteUser: async (req, res) => {
    try {
      const user = await User.findByIdAndDelete(req.params.id);
      if (!user) return response.notFound(res, { message: 'User not found' });
      return response.ok(res, { message: 'User deleted successfully' });
    } catch (error) {
      return response.error(res, error);
    }
  },

  blockUser: async (req, res) => {
    try {
      const { userId, isBlocked } = req.body;
      if (!userId) return response.badReq(res, { message: 'userId required' });

      const nextStatus = isBlocked ? 'suspended' : 'active';
      const user = await User.findByIdAndUpdate(
        userId,
        { isBlocked: Boolean(isBlocked), status: nextStatus, deactivatedAt: null },
        { new: true },
      ).select('-password');
      if (!user) return response.notFound(res, { message: 'User not found' });

      return response.ok(res, {
        message: `User ${isBlocked ? 'suspended' : 'activated'} successfully`,
        data: user,
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  deactivateAccount: async (req, res) => {
    try {
      const user = await User.findByIdAndUpdate(
        req.user._id,
        { status: 'deactivated', deactivatedAt: new Date() },
        { new: true },
      ).select('-password');
      if (!user) return response.notFound(res, { message: 'User not found' });

      return response.ok(res, {
        message: 'Your account has been deactivated',
        data: user,
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  updateUserStatus: async (req, res) => {
    try {
      const { userId, status, reason } = req.body;
      if (!userId || !mongoose.isValidObjectId(userId)) {
        return response.badReq(res, { message: 'Valid userId required' });
      }
      if (String(userId) === String(req.user._id)) {
        return response.badReq(res, { message: 'You cannot change your own account status' });
      }
      if (!['active', 'deactivated', 'suspended'].includes(status)) {
        return response.badReq(res, { message: 'Status must be active, deactivated, or suspended' });
      }

      const update = {
        status,
        isBlocked: status === 'suspended',
        statusReason: typeof reason === 'string' ? reason.trim() : '',
        deactivatedAt: status === 'deactivated' ? new Date() : null,
        ...(status !== 'active' ? { $inc: { tokenVersion: 1 } } : {}),
      };
      const user = await User.findByIdAndUpdate(userId, update, { new: true }).select('-password');
      if (!user) return response.notFound(res, { message: 'User not found' });

      return response.ok(res, {
        message: `Customer account marked as ${status}`,
        data: user,
      });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
