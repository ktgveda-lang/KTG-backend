'use strict';
const express = require('express');
const router = express.Router();
const { subscribe } = require('@controllers/newsletterController');
const rateLimit = require('@middlewares/rateLimit');

router.post(
  '/subscribe',
  rateLimit({ max: 10, message: 'Too many requests. Please wait a minute and try again.' }),
  subscribe,
);

module.exports = router;
