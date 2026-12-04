'use strict';
const express = require('express');
const router = express.Router();
const { getAll } = require('@controllers/activityController');
const auth = require('@middlewares/authMiddleware');

router.get('/', auth('admin', 'superadmin', 'manager'), getAll);

module.exports = router;
