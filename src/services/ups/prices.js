'use strict';
const client = require('./client');
const endpoints = require('./endpoints');

/**
 * Common UPS domestic service codes:
 * 03 - UPS Ground
 * 12 - UPS 3 Day Select
 * 02 - UPS 2nd Day Air
 * 01 - UPS Next Day Air
 * 13 - UPS Next Day Air Saver
 * 14 - UPS Next Day Air Early
 */

async function getRate({ originZip, destZip, weightLb, lengthIn, widthIn, heightIn, serviceCode = '03' }) {
  const shipperNumber = process.env.UPS_ACCOUNT_NUMBER || '';

  const payload = {
    RateRequest: {
      Request: {
        TransactionReference: {
          CustomerContext: 'JR Security Rate Quote',
        },
      },
      Shipment: {
        Shipper: {
          Name: 'JR Security Cameras',
          ...(shipperNumber ? { ShipperNumber: shipperNumber } : {}),
          Address: {
            PostalCode: String(originZip).slice(0, 5),
            CountryCode: 'US',
          },
        },
        ShipTo: {
          Address: {
            PostalCode: String(destZip).slice(0, 5),
            CountryCode: 'US',
          },
        },
        ShipFrom: {
          Address: {
            PostalCode: String(originZip).slice(0, 5),
            CountryCode: 'US',
          },
        },
        Service: {
          Code: String(serviceCode),
        },
        Package: {
          PackagingType: {
            Code: '02',
            Description: 'Customer Supplied Package',
          },
          Dimensions: {
            UnitOfMeasurement: { Code: 'IN' },
            Length: String(Math.max(1, Math.round(Number(lengthIn) || 12))),
            Width: String(Math.max(1, Math.round(Number(widthIn) || 9))),
            Height: String(Math.max(1, Math.round(Number(heightIn) || 2))),
          },
          PackageWeight: {
            UnitOfMeasurement: { Code: 'LBS' },
            Weight: String(Math.max(0.1, Math.round((Number(weightLb) || 1) * 100) / 100)),
          },
        },
      },
    },
  };

  const body = await client.post(endpoints.rate, payload);
  const rated = body?.RateResponse?.RatedShipment;
  const charge =
    rated?.NegotiatedRateCharges?.TotalCharge?.MonetaryValue ||
    rated?.TotalCharges?.MonetaryValue ||
    rated?.RatedPackage?.TotalCharges?.MonetaryValue;

  const price = Number(charge);
  if (!Number.isFinite(price) || price <= 0) {
    throw Object.assign(new Error('UPS did not return a valid price'), {
      name: 'UpsError',
      code: 'no_price',
      retryable: false,
    });
  }

  return { price, serviceCode, raw: rated };
}

module.exports = { getRate };

