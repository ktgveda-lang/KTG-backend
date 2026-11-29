'use strict';
const express = require('express');
const router = express.Router();
const {
  getAll,
  getPublic,
  updateGeneral,
  updateTax,
  updateSecurity,
  updateEmail,
  updatePayment,
  updateShipping,
  updateNotifications,
} = require('@controllers/settingsController');
const auth = require('@middlewares/authMiddleware');
const { upload } = require('@services/fileUpload');

const adminAuth = auth('admin', 'superadmin');

const logoUpload = upload.fields([
  { name: 'logo', maxCount: 1 },
  { name: 'favicon', maxCount: 1 },
]);

router.get('/public', getPublic);

router.get('/', adminAuth, getAll);
router.put('/general', adminAuth, logoUpload, updateGeneral);
router.put('/tax', adminAuth, updateTax);
router.put('/security', adminAuth, updateSecurity);
router.put('/email', adminAuth, updateEmail);
router.put('/payment', adminAuth, updatePayment);
router.put('/shipping', adminAuth, updateShipping);
router.put('/notifications', adminAuth, updateNotifications);

module.exports = router;
