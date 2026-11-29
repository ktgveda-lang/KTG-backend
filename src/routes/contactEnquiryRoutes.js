'use strict';
const express = require('express');
const router = express.Router();
const contactEnquiryController = require('@controllers/contactEnquiryController');
const auth = require('@middlewares/authMiddleware');
const rateLimit = require('@middlewares/rateLimit');

const submitLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  message: 'Too many enquiries submitted. Please wait a minute before trying again.',
});

const adminAuth = auth('admin', 'superadmin', 'manager');

router.post('/', submitLimiter, contactEnquiryController.submit);

router.get('/stats', adminAuth, contactEnquiryController.getStats);
router.get('/export', adminAuth, contactEnquiryController.exportCsv);
router.get('/', adminAuth, contactEnquiryController.getAll);
router.get('/:id', adminAuth, contactEnquiryController.getById);
router.put('/:id', adminAuth, contactEnquiryController.update);
router.delete('/:id', auth('admin', 'superadmin'), contactEnquiryController.remove);

module.exports = router;
