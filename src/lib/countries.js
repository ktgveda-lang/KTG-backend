'use strict';

const COUNTRIES = {
  US: { name: 'United States', postal: /^\d{5}(-\d{4})?$/, postalLabel: 'ZIP code', states: 'US' },
  CA: { name: 'Canada', postal: /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d$/i, postalLabel: 'Postal code', states: 'CA' },
  AU: { name: 'Australia', postal: /^\d{4}$/, postalLabel: 'Postcode', states: 'AU' },
  GB: { name: 'United Kingdom', postal: /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/i, postalLabel: 'Postcode' },
  NZ: { name: 'New Zealand', postal: /^\d{4}$/, postalLabel: 'Postcode' },
  IE: { name: 'Ireland', postal: /^[A-Z]\d{2}\s?[A-Z\d]{4}$/i, postalLabel: 'Eircode' },
  IN: { name: 'India', postal: /^\d{6}$/, postalLabel: 'PIN code' },
  DE: { name: 'Germany', postal: /^\d{5}$/, postalLabel: 'Postal code' },
  FR: { name: 'France', postal: /^\d{5}$/, postalLabel: 'Postal code' },
  NL: { name: 'Netherlands', postal: /^\d{4}\s?[A-Z]{2}$/i, postalLabel: 'Postal code' },
};

const STATE_CODES = {
  CA: ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'],
  AU: ['ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA'],
};

const GENERIC_POSTAL = /^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/;
for (const [code, name] of require('./worldCountries')) {
  if (!COUNTRIES[code]) COUNTRIES[code] = { name, postal: GENERIC_POSTAL, postalLabel: 'Postal code' };
}

const DEFAULT_COUNTRY = 'US';

module.exports = { COUNTRIES, STATE_CODES, DEFAULT_COUNTRY };
