'use strict';
const client = require('./client');
const endpoints = require('./endpoints');

async function getTrackingDetails(inquiryNumber) {
  const cleanNumber = String(inquiryNumber || '').trim();
  if (!cleanNumber) throw new client.UpsError('Tracking number is required', { code: 'missing_tracking' });

  const path = `${endpoints.track}/${encodeURIComponent(cleanNumber)}`;
  const body = await client.get(path);

  const shipment = body?.trackResponse?.shipment?.[0];
  const pkg = shipment?.package?.[0];
  const activity = pkg?.activity || [];
  const latest = activity[0] || {};

  return {
    trackingNumber: cleanNumber,
    status: latest?.status?.description || pkg?.currentStatus?.description || 'In Transit',
    statusCode: latest?.status?.type || pkg?.currentStatus?.type || '',
    estimatedDelivery: pkg?.deliveryDate?.[0]?.date || shipment?.deliveryDate?.[0]?.date || null,
    activity,
    raw: body,
  };
}

module.exports = { getTrackingDetails };

