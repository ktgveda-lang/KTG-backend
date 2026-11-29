'use strict';
const express = require('express');
const router = express.Router();
const reportController = require('@controllers/reportController');
const auth = require('@middlewares/authMiddleware');

const adminAuth = auth('admin', 'superadmin', 'manager');

router.get('/orders', adminAuth, reportController.ordersReport);
router.get('/revenue', adminAuth, reportController.revenueReport);
router.get('/products', adminAuth, reportController.productsReport);
router.get('/users', adminAuth, reportController.usersReport);
router.get('/inventory', adminAuth, reportController.inventoryReport);

module.exports = router;
