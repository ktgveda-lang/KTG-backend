'use strict';
const client = require('./client');
const endpoints = require('./endpoints');

const ABBREVIATIONS = {
  AVENUE: 'AVE', STREET: 'ST', ROAD: 'RD', DRIVE: 'DR', LANE: 'LN', BOULEVARD: 'BLVD', COURT: 'CT', CIRCLE: 'CIR', PLACE: 'PL',
  HIGHWAY: 'HWY', PARKWAY: 'PKWY', TRAIL: 'TRL', TERRACE: 'TER', SQUARE: 'SQ', ROUTE: 'RTE', LOOP: 'LOOP', WAY: 'WAY',
  NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', NORTHEAST: 'NE', NORTHWEST: 'NW', SOUTHEAST: 'SE', SOUTHWEST: 'SW',
  APARTMENT: 'APT', SUITE: 'STE', BUILDING: 'BLDG', FLOOR: 'FL', ROOM: 'RM', DEPARTMENT: 'DEPT', 'P O': 'PO',
};
const norm = (v) =>
  String(v || '')
    .toUpperCase()
    .replace(/[.,#]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => ABBREVIATIONS[word] || word)
    .join('')
    .replace(/[^A-Z0-9]/g, '');

async function validateAddress({ line1, line2, city, state, zip }) {
  let body;
  try {
    body = await client.get(endpoints.address, {
      streetAddress: line1,
      secondaryAddress: line2 || undefined,
      city: city || undefined,
      state,
      ZIPCode: zip ? String(zip).slice(0, 5) : undefined,
    });
  } catch (error) {
    if (error.name === 'UspsError' && (error.status === 400 || error.status === 404)) {
      return { status: 'not_found', standardized: null, message: "We couldn't find this address. Please check it.", dpv: null };
    }
    throw error;
  }

  const a = body?.address;
  if (!a || !a.streetAddress) return { status: 'not_found', standardized: null, message: "We couldn't find this address. Please check it.", dpv: null };

  const dpv = body.additionalInfo?.DPVConfirmation || null;
  const standardized = {
    line1: a.streetAddress,
    line2: a.secondaryAddress || '',
    city: a.city,
    state: a.state,
    zip: a.ZIPCode,
    zip4: a.ZIPPlus4 || '',
  };

  const same =
    norm(line1) === norm(standardized.line1) &&
    norm(line2) === norm(standardized.line2) &&
    norm(city) === norm(standardized.city) &&
    norm(state) === norm(standardized.state) &&
    norm(String(zip).slice(0, 5)) === norm(standardized.zip);

  if (dpv === 'N') return { status: 'unverified', standardized, message: "USPS couldn't confirm this delivery address.", dpv };
  if (dpv === 'D' || dpv === 'S') return { status: 'needs_unit', standardized, message: 'This building has apartments or suites — please add the apartment / suite number.', dpv };
  return { status: same ? 'verified' : 'corrected', standardized, message: same ? 'Address verified.' : 'USPS suggests this standard form of your address.', dpv };
}

async function cityStateFromZip(zip) {
  try {
    const body = await client.get(endpoints.cityState, { ZIPCode: String(zip).slice(0, 5) });
    if (!body?.city || !body?.state) return null;
    return { city: body.city, state: body.state, zip: body.ZIPCode || String(zip).slice(0, 5) };
  } catch (error) {
    if (error.name === 'UspsError' && (error.status === 400 || error.status === 404)) return null;
    throw error;
  }
}

module.exports = { validateAddress, cityStateFromZip };
