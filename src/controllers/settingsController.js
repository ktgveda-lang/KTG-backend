'use strict';
const Settings = require('@models/Settings');
const response = require('@responses');
const { getContact, contactIssue } = require('@lib/siteContact');
const { uspsSettingsIssue } = require('@lib/shipping/usps');
const { upsSettingsIssue } = require('@lib/shipping/ups');

const getOrCreate = () =>
  Settings.findOneAndUpdate(
    { _key: 'app_settings' },
    { $setOnInsert: { _key: 'app_settings' } },
    { upsert: true, new: true },
  );

const trimIfString = (value) => (typeof value === 'string' ? value.trim() : value);

const updateSection = (section) => async (req, res) => {
  try {
    if (section === 'shipping') {
      const issue = contactIssue({ shipping: req.body }) || uspsSettingsIssue(req.body) || upsSettingsIssue(req.body);
      if (issue) return response.badReq(res, { message: issue });
    }
    const payload = {};
    Object.keys(req.body).forEach((key) => {
      const value = trimIfString(req.body[key]);
      if (value === '••••••••') return;
      payload[`${section}.${key}`] = value;
    });

    const settings = await Settings.findOneAndUpdate(
      { _key: 'app_settings' },
      { $set: payload },
      { upsert: true, new: true },
    );

    return response.ok(res, {
      message: `${section.charAt(0).toUpperCase() + section.slice(1)} settings updated`,
      data: settings[section],
    });
  } catch (error) {
    return response.error(res, error);
  }
};

module.exports = {
  getAll: async (req, res) => {
    try {
      const settings = await getOrCreate();
      const data = settings.toObject();
      if (data.email?.smtpPass) data.email.smtpPass = '••••••••';
      if (data.payment?.razorpayKeySecret) data.payment.razorpayKeySecret = '••••••••';
      if (data.shipping?.auspostApiKey) data.shipping.auspostApiKey = '••••••••';
      if (data.shipping?.auspostPassword) data.shipping.auspostPassword = '••••••••';
      return response.ok(res, { data });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getPublic: async (req, res) => {
    try {
      const settings = await getOrCreate();
      const contact = await getContact();
      return response.ok(res, {
        data: {
          storeName: settings.general.storeName,
          logo: settings.general.logo,
          favicon: settings.general.favicon,
          currency: settings.general.currency,
          language: settings.general.language,
          contactEmail: settings.general.contactEmail || '',
          contactPhone: settings.general.contactPhone || '',
          whatsappNumber: settings.general.whatsappNumber || '',
          businessHours: settings.general.businessHours || '',
          address: settings.general.address || '',
          returnAddress: contact.returnAddress,
          socialLinks: settings.general.socialLinks,
          maintenanceMode: settings.general.maintenanceMode,
          tax: {
            gstEnabled: settings.tax.gstEnabled,
            gstRate: settings.tax.gstRate,
            taxIncludedInPrice: settings.tax.taxIncludedInPrice,
          },
          payment: {
            codEnabled: settings.payment.codEnabled,
            minimumOrderAmount: settings.payment.minimumOrderAmount,
            razorpayEnabled: settings.payment.razorpayEnabled,
            razorpayKeyId: settings.payment.razorpayKeyId,
            stripeEnabled: settings.payment.stripeEnabled,
          },
          shipping: {
            auspostEnabled: settings.shipping?.auspostEnabled || false,
          },
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  updateGeneral: async (req, res) => {
    try {
      const issue = contactIssue({ general: req.body });
      if (issue) return response.badReq(res, { message: issue });
      const payload = { ...req.body };
      if (req.files?.logo?.[0]) payload.logo = req.files.logo[0].path;
      if (req.files?.favicon?.[0]) payload.favicon = req.files.favicon[0].path;

      const update = {};
      Object.keys(payload).forEach((key) => {
        update[`general.${key}`] = payload[key];
      });

      if (req.body.currency && typeof req.body.currency === 'object') {
        Object.keys(req.body.currency).forEach((k) => {
          update[`general.currency.${k}`] = req.body.currency[k];
        });
        delete update['general.currency'];
      }
      if (req.body.socialLinks && typeof req.body.socialLinks === 'object') {
        Object.keys(req.body.socialLinks).forEach((k) => {
          update[`general.socialLinks.${k}`] = req.body.socialLinks[k];
        });
        delete update['general.socialLinks'];
      }

      const settings = await Settings.findOneAndUpdate(
        { _key: 'app_settings' },
        { $set: update },
        { upsert: true, new: true },
      );

      return response.ok(res, { message: 'General settings updated', data: settings.general });
    } catch (error) {
      return response.error(res, error);
    }
  },

  updateTax: updateSection('tax'),
  updateSecurity: updateSection('security'),
  updateEmail: updateSection('email'),
  updatePayment: updateSection('payment'),
  updateShipping: updateSection('shipping'),
  updateNotifications: updateSection('notifications'),
};
