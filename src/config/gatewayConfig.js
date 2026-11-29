'use strict';
const Settings = require('@models/Settings');

const getSettings = async () => {
  const settings = await Settings.findOne({ _key: 'app_settings' }).lean();
  return settings || {};
};

const getAuspostConfig = async () => {
  const { shipping = {} } = await getSettings();

  return {
    env: shipping.auspostEnv || process.env.AUSPOST_ENV || 'test',
    apiKey: shipping.auspostApiKey || process.env.AUSPOST_API_KEY,
    password: shipping.auspostPassword || process.env.AUSPOST_PASSWORD,
    warehousePostcode: shipping.warehousePostcode || process.env.WAREHOUSE_POSTCODE,
    warehouseAddress: {
      name: shipping.warehouseName || process.env.WAREHOUSE_NAME,
      line1: shipping.warehouseLine1 || process.env.WAREHOUSE_LINE1,
      line2: shipping.warehouseLine2 || process.env.WAREHOUSE_LINE2,
      suburb: shipping.warehouseSuburb || process.env.WAREHOUSE_SUBURB,
      state: shipping.warehouseState || process.env.WAREHOUSE_STATE,
      postcode: shipping.warehousePostcode || process.env.WAREHOUSE_POSTCODE,
      phone: shipping.warehousePhone || process.env.WAREHOUSE_PHONE,
    },
    accountNumbers: {
      STANDARD:
        shipping.enableStandard !== false ? (shipping.accountNumberStandard || process.env.AUSPOST_ACCOUNT_NUMBER_STANDARD) : null,
      SAMEDAY: 
        shipping.enableSameday !== false ? (shipping.accountNumberSameday || process.env.AUSPOST_ACCOUNT_NUMBER_SAMEDAY) : null,
      STARTRACK:
        shipping.enableStartrack !== false ? (shipping.accountNumberStartrack || process.env.AUSPOST_ACCOUNT_NUMBER_STARTRACK) : null,
    },
  };
};

module.exports = { getAuspostConfig };
