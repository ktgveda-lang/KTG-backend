'use strict';
const express = require('express');
const router = express.Router();
const {
  submit,
  getAll,
  getById,
  update,
  respond,
  remove,
  getUnreadCount,
} = require('@controllers/faqQuestionController');
const auth = require('@middlewares/authMiddleware');
const optionalAuth = require('@middlewares/optionalAuthMiddleware');
const rateLimit = require('@middlewares/rateLimit');

router.post('/', rateLimit({ max: 8, message: 'Too many messages. Please wait a minute and try again.' }), optionalAuth(), submit);

router.get('/', auth('admin', 'superadmin', 'manager'), getAll);
router.get('/unread-count', auth('admin', 'superadmin', 'manager'), getUnreadCount);
router.get('/:id', auth('admin', 'superadmin', 'manager'), getById);
router.put('/:id', auth('admin', 'superadmin', 'manager'), update);
router.post('/:id/respond', auth('admin', 'superadmin', 'manager'), respond);
router.delete('/:id', auth('admin', 'superadmin'), remove);

module.exports = router;
