'use strict';

module.exports = {
  token: '/oauth2/v3/token',
  address: '/addresses/v3/address',
  cityState: '/addresses/v3/city-state',
  zipCode: '/addresses/v3/zipcode',
  baseRates: '/prices/v3/base-rates/search',
  totalRates: '/prices/v3/total-rates/search',
  shippingOptions: '/shipments/v3/options/search',
  serviceStandards: '/service-standards/v3/estimates',
  paymentAuthorization: '/payments/v3/payment-authorization',
  label: '/labels/v3/label',
  returnLabel: '/labels/v3/return-label',
  scanForm: '/scan-forms/v3/scan-form',
  pickup: '/pickup/v3/carrier-pickup',
  pickupEligibility: '/pickup/v3/carrier-pickup/eligibility',
  trackingSubscriptions: process.env.USPS_TRACKING_SUBSCRIPTION_PATH || '',
  tracking: process.env.USPS_TRACKING_PATH || '/tracking/v3/tracking',
};
