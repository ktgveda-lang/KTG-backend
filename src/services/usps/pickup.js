'use strict';
const client = require('./client');
const endpoints = require('./endpoints');
const { party } = require('./labels');

const eligibility = (address) => client.post(endpoints.pickupEligibility, { pickupAddress: party(address) });

async function schedulePickup({ address, packages, pickupDate, location = 'FRONT_DOOR' }) {
  const body = await client.request('POST', endpoints.pickup, {
    body: { pickupDate, pickupAddress: party(address), packages, estimatedWeight: packages.reduce((s, p) => s + (p.weightLb || 0), 0), pickupLocation: { packageLocation: location } },
    noRetry: true,
  });
  return { confirmation: body?.confirmationNumber || '', meta: body };
}

module.exports = { eligibility, schedulePickup };
