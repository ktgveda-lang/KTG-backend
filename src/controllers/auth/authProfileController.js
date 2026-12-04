'use strict';
const { passwordIssue } = require('@lib/validators');
const User = require('@models/User');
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

      const user = await User.findByIdAndUpdate(req.user._id, update, { new: true }).select('-password');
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
      if (!isMatch) return response.badReq(res, { message: 'Current password is incorrect' });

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
      if (!isMatch) return response.badReq(res, { message: 'Current password is incorrect' });

      await Verification.deleteMany({ user: String(user._id), purpose: 'password_change' });
      const otp = generateOtp();
      if (process.env.NODE_ENV !== 'production') {
        console.log(`\n[DEV] Password Change OTP: ${otp}\n`);
      }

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
        message: 'Verification code sent to your email',
        token,
        email: maskEmail(user.email),
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  verifyPasswordChangeOtp: async (req, res) => {
    try {
      const { otp, token, newPassword } = req.body;
      if (!otp || !token || !newPassword) {
        return response.badReq(res, { message: 'Verification code, token, and new password are required' });
      }
      const weakNew = passwordIssue(newPassword);
      if (weakNew) return response.badReq(res, { message: weakNew });

      const user = await User.findById(req.user._id);
      if (!user) return response.notFound(res, { message: 'User not found' });

      let verId;
      try {
        verId = await userHelper.decode(token);
      } catch {
        return response.badReq(res, { message: 'Invalid or expired token' });
      }

      const ver = await Verification.findOne({ _id: verId, user: String(user._id), purpose: 'password_change' });
      if (!ver) return response.badReq(res, { message: 'Verification session not found' });
      if (new Date() > ver.expiration_at) {
        await Verification.deleteOne({ _id: ver._id });
        return response.badReq(res, { message: 'OTP expired' });
      }
      if ((ver.attempts || 0) >= 5) return response.badReq(res, { message: 'Too many attempts. Request a new OTP.' });

      const isDevOtp = process.env.NODE_ENV !== 'production' && String(otp).trim() === '0000';
      if (!isDevOtp && String(ver.otp) !== String(otp).trim()) {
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

  deactivateAccount: async (req, res) => {
    try {
      const user = await User.findByIdAndUpdate(
        req.user._id,
        { status: 'deactivated', deactivatedAt: new Date(), $inc: { tokenVersion: 1 } },
        { new: true },
      ).select('-password');
      if (!user) return response.notFound(res, { message: 'User not found' });
      return response.ok(res, { message: 'Your account has been deactivated', data: user });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
