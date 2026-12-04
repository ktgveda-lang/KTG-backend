'use strict';
const express = require('express');
const router = express.Router();
const { getAvailable } = require('@controllers/couponController');

router.get('/public', getAvailable);

module.exports = router;
