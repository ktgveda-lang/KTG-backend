'use strict';
const express = require('express');
const router = express.Router();
const dashboardController = require('@controllers/dashboardController');
const auth = require('@middlewares/authMiddleware');

const adminAuth = auth('admin', 'superadmin', 'manager');

router.get('/overview', adminAuth, dashboardController.getOverview);
router.get('/sales-chart', adminAuth, dashboardController.getSalesChart);
router.get('/top-products', adminAuth, dashboardController.getTopProducts);
router.get('/recent-orders', adminAuth, dashboardController.getRecentOrders);
router.get('/low-stock', adminAuth, dashboardController.getLowStock);

module.exports = router;
