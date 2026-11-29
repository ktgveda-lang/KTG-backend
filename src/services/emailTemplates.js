'use strict';
const {
  BRAND,
  esc,
  money,
  htmlToText,
  uspsTrackUrl,
} = require('./emailTemplates/layout');
const authTemplates = require('./emailTemplates/authTemplates');
const orderTemplates = require('./emailTemplates/orderTemplates');
const contactTemplates = require('./emailTemplates/contactTemplates');

module.exports = {
  BRAND,
  esc,
  money,
  htmlToText,
  uspsTrackUrl,
  ...authTemplates,
  ...orderTemplates,
  ...contactTemplates,
};
