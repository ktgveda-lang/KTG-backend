'use strict';
const Settings = require('@models/Settings');
const { US_STATES, isEmail } = require('./validators');

const DEFAULTS = {
  email: 'support@jrsecuritycameras.com',
  phone: '09037374184',
  address: '3585 108th Avenue, Allegan, Michigan, United States, 49010-9126',
};

const clean = (v) => (typeof v === 'string' ? v.trim() : '');

const formatWarehouse = (s = {}) => {
  const zip = [clean(s.warehousePostcode), clean(s.warehouseZip4)].filter(Boolean).join('-');
  const stateZip = [clean(s.warehouseState), zip].filter(Boolean).join(' ');
  const parts = [clean(s.warehouseLine1), clean(s.warehouseLine2), clean(s.warehouseCity), stateZip].filter(Boolean);
  return clean(s.warehouseLine1) && clean(s.warehouseCity) ? parts.join(', ') : '';
};

async function getContact() {
  const settings = await Settings.findOne({ _key: 'app_settings' }).lean();
  const general = settings?.general || {};
  const shipping = settings?.shipping || {};
  const email = clean(general.contactEmail) || DEFAULTS.email;
  const phone = clean(general.contactPhone) || DEFAULTS.phone;
  const address = clean(general.address) || DEFAULTS.address;
  const warehouseAddress = formatWarehouse(shipping);
  return {
    email,
    phone,
    address,
    returnAddress: warehouseAddress || address,
    warehouseAddress,
  };
}

const escapeHtml = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function fillContactTokens(html, contact) {
  if (typeof html !== 'string') return html;
  const values = {
    contact_email: contact.email,
    contact_phone: contact.phone,
    contact_address: contact.address,
    return_address: contact.returnAddress,
  };
  return html.replace(/\{\{\s*(contact_email|contact_phone|contact_address|return_address)\s*\}\}/g, (_m, key) => escapeHtml(values[key]));
}

const PHONE = /^[+()\-.\s\d]{7,25}$/;
const ZIP5 = /^\d{5}$/;
const ZIP4 = /^\d{4}$/;

function contactIssue({ general = {}, shipping = {} } = {}) {
  const email = clean(general.contactEmail);
  if (email && !isEmail(email)) return 'Enter a valid contact email address';
  const phone = clean(general.contactPhone);
  if (phone && !(PHONE.test(phone) && phone.replace(/\D/g, '').length >= 7)) return 'Enter a valid contact phone number';

  const wEmail = clean(shipping.warehouseEmail);
  if (wEmail && !isEmail(wEmail)) return 'Enter a valid warehouse email address';
  const wPhone = clean(shipping.warehousePhone);
  if (wPhone && !(PHONE.test(wPhone) && wPhone.replace(/\D/g, '').length >= 7)) return 'Enter a valid warehouse phone number';
  const state = clean(shipping.warehouseState).toUpperCase();
  if (state && !(state in US_STATES)) return 'Choose a valid US state for the warehouse';
  const zip = clean(shipping.warehousePostcode);
  if (zip && !ZIP5.test(zip)) return 'The warehouse ZIP code must be 5 digits';
  const zip4 = clean(shipping.warehouseZip4);
  if (zip4 && !ZIP4.test(zip4)) return 'ZIP+4 must be 4 digits';
  return null;
}

module.exports = { DEFAULTS, getContact, formatWarehouse, fillContactTokens, contactIssue };
