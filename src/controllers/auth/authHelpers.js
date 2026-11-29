'use strict';
const crypto = require('crypto');
const Verification = require('@models/verification');
const response = require('@responses');
const userHelper = require('../../helper/user');
const { sendOtpEmail } = require('@services/emailService');

const emailRegex = (email) => new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

const maskEmail = (email) => String(email).replace(/^(.).*(@.*)$/, '$1***$2');

const generateOtp = () => {
  const fixed = process.env.NODE_ENV !== 'production' ? String(process.env.FIXED_OTP || '') : '';
  return /^\d{4}$/.test(fixed) ? fixed : crypto.randomInt(1000, 10000).toString();
};

const sendLoginOtp = async (res, user) => {
  await Verification.deleteMany({ user: String(user._id), purpose: 'login' });
  const otp = generateOtp();
  const ver = await Verification.create({
    user: String(user._id),
    otp,
    purpose: 'login',
    expiration_at: new Date(Date.now() + 5 * 60 * 1000),
  });
  try {
    await sendOtpEmail({ email: user.email, name: user.fullname, otp, purpose: 'login' });
  } catch (mailErr) {
    console.error('Login OTP email failed:', mailErr);
    await Verification.deleteOne({ _id: ver._id });
    return response.error(res, { message: mailErr?.message || 'Failed to send the sign-in code. Please try again.' });
  }
  const token = await userHelper.encode(ver._id);
  return response.ok(res, {
    message: 'We emailed you a sign-in code',
    requiresOtp: true,
    token,
    email: maskEmail(user.email),
  });
};

module.exports = {
  emailRegex,
  maskEmail,
  generateOtp,
  sendLoginOtp,
};
