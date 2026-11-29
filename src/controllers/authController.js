'use strict';

module.exports = {
  ...require('./auth/authSessionController'),
  ...require('./auth/authProfileController'),
  ...require('./auth/customerAdminController'),
};
