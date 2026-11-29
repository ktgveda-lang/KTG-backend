'use strict';
const express = require('express');
const router = express.Router();
const {
  send,
  broadcast,
  getAll,
  getMyNotifications,
  getUnreadCount,
  markAsRead,
  markAllRead,
  deleteNotification,
  clearAll,
} = require('@controllers/notificationController');
const auth = require('@middlewares/authMiddleware');

router.get('/my', auth(), getMyNotifications);
router.get('/unread-count', auth(), getUnreadCount);
router.patch('/read-all', auth(), markAllRead);
router.delete('/clear-all', auth(), clearAll);
router.patch('/:id/read', auth(), markAsRead);
router.delete('/:id', auth(), deleteNotification);

router.post('/send', auth('admin', 'superadmin', 'manager'), send);
router.post('/broadcast', auth('admin', 'superadmin'), broadcast);
router.get('/', auth('admin', 'superadmin', 'manager'), getAll);

module.exports = router;
