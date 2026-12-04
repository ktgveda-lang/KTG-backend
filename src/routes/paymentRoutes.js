'use strict';
const express = require('express');
const router = express.Router();
const {
  getAllPayments,
  createRazorpayIntent,
  verifyRazorpayPayment,
} = require('@controllers/paymentController');
const auth = require('@middlewares/authMiddleware');
const optionalAuth = require('@middlewares/optionalAuthMiddleware');

router.get('/', auth('admin', 'superadmin', 'manager'), getAllPayments);
router.post('/razorpay/create-order', optionalAuth(), createRazorpayIntent);
router.post('/razorpay/verify', optionalAuth(), verifyRazorpayPayment);

module.exports = router;
