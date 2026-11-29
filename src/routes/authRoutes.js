'use strict';
const express = require('express');
const router = express.Router();
const {
  register,
  login,
  verifyLoginOTP,
  resendLoginOTP,
  sendOTP,
  verifyOTP,
  resendOTP,
  changePassword,
  updatePassword,
  requestPasswordChangeOtp,
  verifyPasswordChangeOtp,
  myProfile,
  updateProfile,
  getAllUsers,
  getUserById,
  updateUserByAdmin,
  deleteUser,
  blockUser,
  deactivateAccount,
  updateUserStatus,
} = require('@controllers/authController');
const auth = require('@middlewares/authMiddleware');
const rateLimit = require('@middlewares/rateLimit');

const authLimiter = rateLimit({ max: 15 });
const otpLimiter = rateLimit({ max: 6 });
const { upload } = require('@services/fileUpload');

router.post('/register', authLimiter, register);
router.post('/login', authLimiter, login);
router.post('/login/verify', authLimiter, verifyLoginOTP);
router.post('/login/resend', otpLimiter, resendLoginOTP);
router.post('/send-otp', otpLimiter, sendOTP);
router.post('/verify-otp', authLimiter, verifyOTP);
router.post('/resend-otp', otpLimiter, resendOTP);
router.post('/change-password', authLimiter, changePassword);

router.get('/profile', auth(), myProfile);
router.put('/profile', auth(), upload.single('image'), updateProfile);
router.put('/password', auth(), updatePassword);
router.post('/password/request-otp', auth(), otpLimiter, requestPasswordChangeOtp);
router.put('/password/verify-otp', auth(), authLimiter, verifyPasswordChangeOtp);
router.post('/deactivate', auth(), deactivateAccount);

router.get('/users', auth('admin'), getAllUsers);
router.get('/users/:id', auth('admin'), getUserById);
router.put('/users/block', auth('admin'), blockUser);
router.put('/users/status', auth('admin'), updateUserStatus);
router.put('/users/:id', auth('admin'), updateUserByAdmin);
router.delete('/users/:id', auth('admin'), deleteUser);

module.exports = router;
