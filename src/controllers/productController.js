'use strict';

module.exports = {
  ...require('./product/productAdminController'),
  ...require('./product/productPublicController'),
};
