'use strict';
const express = require('express');
const router = express.Router();
const {
  create,
  getPublicReviews,
  getProductReviews,
  getMyReviews,
  getAllReviews,
  adminCreate,
  adminUpdate,
  updateStatus,
  reportReview,
  markHelpful,
  replyToReview,
  deleteReview,
} = require('@controllers/reviewController');
const auth = require('@middlewares/authMiddleware');
const { upload } = require('@services/fileUpload');

router.get('/public', getPublicReviews);
router.get('/product/:productId', getProductReviews);

router.post('/', auth(), upload.array('images', 5), create);
router.get('/my', auth(), getMyReviews);
router.post('/:id/report', auth(), reportReview);
router.post('/:id/helpful', auth(), markHelpful);

router.get('/', auth('admin', 'superadmin', 'manager'), getAllReviews);
router.post('/admin', auth('admin', 'superadmin', 'manager'), adminCreate);
router.put('/admin/:id', auth('admin', 'superadmin', 'manager'), adminUpdate);
router.put('/:id/status', auth('admin', 'superadmin', 'manager'), updateStatus);
router.post('/:id/reply', auth('admin', 'superadmin', 'manager'), replyToReview);

router.delete('/:id', auth(), deleteReview);

module.exports = router;
