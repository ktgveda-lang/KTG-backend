'use strict';
const express = require('express');
const router = express.Router();
const {
  placeOrder,
  quote,
  checkoutConfig,
  getAllOrders,
  getMyOrders,
  getOrderById,
  updateStatus,
  updateNotes,
  updateOrder,
  duplicateOrder,
  addComment,
  removeComment,
  sendInvoice,
  printInvoice,
  downloadInvoice,
  removeOrder,
  cancelOrder,
  requestReturn,
  handleReturn,
  getStats,
  getOrderStats,
} = require('@controllers/orderController');
const auth = require('@middlewares/authMiddleware');
const optionalAuth = require('@middlewares/optionalAuthMiddleware');

router.get('/checkout-config', checkoutConfig);
router.post('/quote', optionalAuth(), quote);
router.post('/', optionalAuth(), placeOrder);
router.get('/my', auth(), getMyOrders);
router.post('/:id/cancel', auth(), cancelOrder);
router.post('/:id/return', auth(), requestReturn);

router.get('/stats', auth('admin', 'superadmin', 'manager'), getStats);
router.get('/analytics', auth('admin', 'superadmin', 'manager'), getOrderStats);
router.get('/', auth('admin', 'superadmin', 'manager'), getAllOrders);
router.put('/:id/status', auth('admin', 'superadmin', 'manager'), updateStatus);
router.put('/:id/notes', auth('admin', 'superadmin', 'manager'), updateNotes);
router.put('/:id/return', auth('admin', 'superadmin'), handleReturn);

router.put('/:id', auth('admin', 'superadmin', 'manager'), updateOrder);
router.post('/:id/duplicate', auth('admin', 'superadmin', 'manager'), duplicateOrder);
router.post('/:id/comments', auth('admin', 'superadmin', 'manager'), addComment);
router.delete('/:id/comments/:entryId', auth('admin', 'superadmin', 'manager'), removeComment);
router.post('/:id/invoice', auth('admin', 'superadmin', 'manager'), sendInvoice);
router.get('/:id/invoice/print', optionalAuth(), printInvoice);
router.get('/:id/invoice/download', optionalAuth(), downloadInvoice);
router.delete('/:id', auth('admin', 'superadmin'), removeOrder);

router.get('/:id', auth(), getOrderById);

module.exports = router;
