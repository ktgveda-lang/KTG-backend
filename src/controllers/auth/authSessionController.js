'use strict';
const { isEmail, passwordIssue } = require('@lib/validators');
const User = require('@models/User');
const Verification = require('@models/verification');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const response = require('@responses');
const userHelper = require('../../helper/user');
const { sendOtpEmail } = require('@services/emailService');
const customerMail = require('@lib/customerMail');
const { emailRegex, generateOtp, sendLoginOtp } = require('./authHelpers');

module.exports = {
  register: async (req, res) => {
    try {
      const { fullname, email, password, phone } = req.body;

      if (!fullname || !email || !password) {
        return response.badReq(res, { message: 'fullname, email and password are required' });
      }
      if (String(fullname).trim().length < 2) {
        return response.badReq(res, { message: 'Enter your full name' });
      }
      if (!isEmail(email)) return response.badReq(res, { message: 'Enter a valid email address' });
      const weak = passwordIssue(password);
      if (weak) return response.badReq(res, { message: weak });

      const emailKey = String(email).trim().toLowerCase();
      const exists = await User.findOne({ email: emailRegex(emailKey) });
      if (exists) return response.badReq(res, { message: 'Email already registered' });

      const hashed = await bcrypt.hash(password, 10);

      const userPayload = {
        fullname: String(fullname).trim(),
        email: emailKey,
        password: hashed,
        role: 'user',
      };
      if (phone) userPayload.phone = phone;

      const user = await User.create(userPayload);

      const token = jwt.sign({ id: user._id, tv: user.tokenVersion || 0 }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || '7d',
      });

      customerMail.welcome(user);

      const data = await User.findById(user._id).select('-password');
      return response.created(res, { message: 'Registered successfully', data, token });
    } catch (error) {
      return response.error(res, error);
    }
  },

  verifyLoginOTP: async (req, res) => {
    try {
      const { otp, token } = req.body;
      if (!otp || !token) return response.badReq(res, { message: 'Code and token required' });

      let verId;
      try {
        verId = await userHelper.decode(token);
      } catch {
        return response.badReq(res, { message: 'Invalid or expired token' });
      }
      const ver = await Verification.findOne({ _id: verId, purpose: 'login' });
      if (!ver) return response.badReq(res, { message: 'Invalid or expired token' });
      if (new Date() > ver.expiration_at) {
        await Verification.deleteOne({ _id: ver._id });
        return response.badReq(res, { message: 'Code expired. Sign in again.' });
      }
      if (ver.attempts >= 5) {
        await Verification.deleteOne({ _id: ver._id });
        return response.badReq(res, { message: 'Too many attempts. Sign in again.' });
      }
      if (String(otp).trim() !== ver.otp) {
        ver.attempts += 1;
        await ver.save();
        return response.badReq(res, { message: 'Incorrect code' });
      }

      await Verification.deleteOne({ _id: ver._id });
      const user = await User.findById(ver.user);
      if (!user || user.isBlocked || user.role !== 'admin') {
        return response.unAuthorize(res, { message: 'Your account cannot sign in' });
      }

      user.lastLogin = new Date();
      await user.save();
      const jwtToken = jwt.sign({ id: user._id, tv: user.tokenVersion || 0 }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || '7d',
      });
      const userData = await User.findById(user._id).select('-password');
      return response.ok(res, { message: 'Login successful', token: jwtToken, user: userData });
    } catch (error) {
      return response.error(res, error);
    }
  },

  resendLoginOTP: async (req, res) => {
    try {
      const { token } = req.body;
      if (!token) return response.badReq(res, { message: 'Token required' });
      let verId;
      try {
        verId = await userHelper.decode(token);
      } catch {
        return response.badReq(res, { message: 'Invalid or expired token' });
      }
      const ver = await Verification.findOne({ _id: verId, purpose: 'login' });
      if (!ver) return response.badReq(res, { message: 'Session expired. Sign in again.' });
      if (Date.now() - new Date(ver.createdAt).getTime() < 30 * 1000) {
        return response.badReq(res, { message: 'Please wait a few seconds before requesting another code.' });
      }
      const user = await User.findById(ver.user);
      if (!user || user.isBlocked || user.role !== 'admin') {
        return response.unAuthorize(res, { message: 'Your account cannot sign in' });
      }
      return await sendLoginOtp(res, user);
    } catch (error) {
      return response.error(res, error);
    }
  },

  login: async (req, res) => {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return response.badReq(res, { message: 'Email and password are required' });
      }

      const user = await User.findOne({ email: emailRegex(String(email).trim().toLowerCase()) });
      if (!user) return response.unAuthorize(res, { message: 'Invalid email or password' });

      const isMatch = await user.comparePassword(password);
      if (!isMatch) return response.unAuthorize(res, { message: 'Invalid email or password' });

      if (user.status === 'deactivated') {
        return response.unAuthorize(res, {
          message: 'Your account is deactivated. Please contact an administrator to reactivate your account.',
        });
      }

      if (user.status === 'suspended' || user.isBlocked) {
        return response.unAuthorize(res, {
          message: 'Your account has been suspended. Please contact support.',
        });
      }

      const otpFlag = String(process.env.ADMIN_LOGIN_OTP || '').toLowerCase();
      if (user.role === 'admin' && otpFlag !== 'off' && otpFlag !== 'false') {
        return await sendLoginOtp(res, user);
      }

      user.lastLogin = new Date();
      await user.save();

      const token = jwt.sign({ id: user._id, tv: user.tokenVersion || 0 }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || '7d',
      });

      const userData = await User.findById(user._id).select('-password');
      return response.ok(res, { message: 'Login successful', token, user: userData });
    } catch (error) {
      return response.error(res, error);
    }
  },

  sendOTP: async (req, res) => {
    try {
      const { email } = req.body;
      if (!email) return response.badReq(res, { message: 'Email required' });

      const normalizedEmail = String(email).trim().toLowerCase();
      const user = await User.findOne({ email: emailRegex(normalizedEmail) });
      if (!user) return response.badReq(res, { message: 'No account found with this email' });

      const existing = await Verification.findOne({ user: user._id, purpose: 'reset' });
      if (existing && Date.now() - new Date(existing.createdAt).getTime() < 30 * 1000) {
        return response.badReq(res, { message: 'Please wait a few seconds before requesting another code.' });
      }

      await Verification.deleteMany({ user: user._id, purpose: 'reset' });

      const otp = generateOtp();
      if (process.env.NODE_ENV !== 'production') {
        console.log(`\n[DEV] Password Reset OTP: ${otp}\n`);
      }
      const ver = await Verification.create({
        user: user._id,
        otp,
        purpose: 'reset',
        expiration_at: new Date(Date.now() + 5 * 60 * 1000),
      });

      try {
        await sendOtpEmail({ email: user.email, name: user.fullname, otp, purpose: 'reset' });
      } catch (mailErr) {
        console.error('OTP email failed:', mailErr);
        await Verification.deleteOne({ _id: ver._id });
        return response.error(res, {
          message: mailErr?.message || 'Failed to send OTP email. Please try again.',
        });
      }

      const token = await userHelper.encode(ver._id);
      return response.ok(res, { message: 'OTP sent to your email', token });
    } catch (error) {
      return response.error(res, error);
    }
  },

  verifyOTP: async (req, res) => {
    try {
      const { otp, token } = req.body;
      if (!otp || !token) return response.badReq(res, { message: 'OTP and token required' });

      let verId;
      try {
        verId = await userHelper.decode(token);
      } catch {
        return response.badReq(res, { message: 'Invalid or expired token' });
      }
      const ver = await Verification.findOne({ _id: verId, purpose: 'reset' });

      if (!ver) return response.badReq(res, { message: 'This code is no longer valid. Please request a new one.' });
      if (new Date() > ver.expiration_at) {
        await Verification.deleteOne({ _id: ver._id });
        return response.badReq(res, { message: 'OTP expired' });
      }
      if (ver.verified) return response.badReq(res, { message: 'OTP already used' });
      if (ver.attempts >= 5) {
        await Verification.deleteOne({ _id: ver._id });
        return response.badReq(res, { message: 'Too many attempts. Request a new OTP.' });
      }

      const isDevOtp = process.env.NODE_ENV !== 'production' && String(otp).trim() === '0000';
      if (!isDevOtp && String(otp).trim() !== ver.otp) {
        ver.attempts += 1;
        await ver.save();
        return response.badReq(res, { message: 'Invalid OTP' });
      }

      ver.verified = true;
      await ver.save();

      const expiry = Date.now() + 10 * 60 * 1000;
      const resetToken = await userHelper.encode(`${ver._id}:${expiry}`);

      return response.ok(res, { message: 'OTP verified', token: resetToken });
    } catch (error) {
      return response.error(res, error);
    }
  },

  resendOTP: async (req, res) => {
    try {
      const { email } = req.body;
      if (!email) return response.badReq(res, { message: 'Email required' });

      const normalizedEmail = String(email).trim().toLowerCase();
      const user = await User.findOne({ email: emailRegex(normalizedEmail) });
      if (!user) return response.badReq(res, { message: 'No account found with this email' });

      const last = await Verification.findOne({ user: user._id, purpose: 'reset' });
      if (last && Date.now() - new Date(last.createdAt).getTime() < 30 * 1000) {
        return response.badReq(res, { message: 'Please wait a few seconds before requesting another code.' });
      }

      await Verification.deleteMany({ user: user._id, purpose: 'reset' });

      const otp = generateOtp();
      if (process.env.NODE_ENV !== 'production') {
        console.log(`\n[DEV] Password Reset OTP: ${otp}\n`);
      }
      const ver = await Verification.create({
        user: user._id,
        otp,
        purpose: 'reset',
        expiration_at: new Date(Date.now() + 5 * 60 * 1000),
      });

      try {
        await sendOtpEmail({ email: user.email, name: user.fullname, otp, purpose: 'reset' });
      } catch (mailErr) {
        console.error('OTP email failed:', mailErr);
        await Verification.deleteOne({ _id: ver._id });
        return response.error(res, {
          message: mailErr?.message || 'Failed to resend OTP email. Please try again.',
        });
      }

      const token = await userHelper.encode(ver._id);
      return response.ok(res, { message: 'OTP resent', token });
    } catch (error) {
      return response.error(res, error);
    }
  },

  changePassword: async (req, res) => {
    try {
      const { token, password } = req.body;
      if (!token || !password) {
        return response.badReq(res, { message: 'Token and new password required' });
      }
      const weakPassword = passwordIssue(password);
      if (weakPassword) return response.badReq(res, { message: weakPassword });

      let decoded;
      try {
        decoded = await userHelper.decode(token);
      } catch {
        return response.forbidden(res, { message: 'Invalid token' });
      }

      const [verID, expiry] = decoded.split(':');
      if (!verID || !expiry || Date.now() > Number(expiry)) {
        return response.forbidden(res, { message: 'Reset session expired. Request a new OTP.' });
      }

      const ver = await Verification.findOne({ _id: verID, purpose: 'reset' });
      if (!ver) return response.forbidden(res, { message: 'Invalid session' });
      if (!ver.verified) return response.forbidden(res, { message: 'OTP not verified' });

      const user = await User.findById(ver.user);
      if (!user) return response.forbidden(res, { message: 'User not found' });

      user.password = await bcrypt.hash(password, 10);
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      await user.save();
      await Verification.deleteOne({ _id: verID });
      customerMail.passwordChanged(user);

      return response.ok(res, { message: 'Password changed successfully. Please login.' });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
