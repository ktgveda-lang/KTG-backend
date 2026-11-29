'use strict';

module.exports = {
  ...require('./order/orderUserController'),
  ...require('./order/orderReturnController'),
  ...require('./order/orderAdminController'),
  ...require('./order/orderEditController'),
};
