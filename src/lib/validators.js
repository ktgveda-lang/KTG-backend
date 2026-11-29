'use strict';
const { COUNTRIES, STATE_CODES, DEFAULT_COUNTRY } = require('./countries');

const US_STATES = {"AL":"Alabama","AK":"Alaska","AZ":"Arizona","AR":"Arkansas","CA":"California","CO":"Colorado","CT":"Connecticut","DE":"Delaware","DC":"District of Columbia","FL":"Florida","GA":"Georgia","HI":"Hawaii","ID":"Idaho","IL":"Illinois","IN":"Indiana","IA":"Iowa","KS":"Kansas","KY":"Kentucky","LA":"Louisiana","ME":"Maine","MD":"Maryland","MA":"Massachusetts","MI":"Michigan","MN":"Minnesota","MS":"Mississippi","MO":"Missouri","MT":"Montana","NE":"Nebraska","NV":"Nevada","NH":"New Hampshire","NJ":"New Jersey","NM":"New Mexico","NY":"New York","NC":"North Carolina","ND":"North Dakota","OH":"Ohio","OK":"Oklahoma","OR":"Oregon","PA":"Pennsylvania","RI":"Rhode Island","SC":"South Carolina","SD":"South Dakota","TN":"Tennessee","TX":"Texas","UT":"Utah","VT":"Vermont","VA":"Virginia","WA":"Washington","WV":"West Virginia","WI":"Wisconsin","WY":"Wyoming"};
const ZIP3_RANGES = {"AL":[[350,369]],"AK":[[995,999]],"AZ":[[850,853],[855,857],[859,860],[863,865]],"AR":[[716,729],[755,755]],"CA":[[900,908],[910,928],[930,961]],"CO":[[800,816]],"CT":[[60,69]],"DE":[[197,199]],"DC":[[200,200],[202,205],[569,569]],"FL":[[320,339],[341,342],[344,344],[346,347],[349,349]],"GA":[[300,319],[398,399]],"HI":[[967,968]],"ID":[[832,838]],"IL":[[600,629]],"IN":[[460,479]],"IA":[[500,516],[520,528]],"KS":[[660,679]],"KY":[[400,427]],"LA":[[700,701],[703,708],[710,714]],"ME":[[39,49]],"MD":[[206,212],[214,219]],"MA":[[10,27],[55,55]],"MI":[[480,499]],"MN":[[550,551],[553,567]],"MS":[[386,397]],"MO":[[630,631],[633,641],[644,658]],"MT":[[590,599]],"NE":[[680,681],[683,693]],"NV":[[889,898]],"NH":[[30,38]],"NJ":[[70,89]],"NM":[[870,875],[877,884]],"NY":[[5,5],[100,119],[120,149]],"NC":[[270,289]],"ND":[[580,588]],"OH":[[430,459]],"OK":[[730,731],[734,741],[743,749]],"OR":[[970,979]],"PA":[[150,196]],"RI":[[28,29]],"SC":[[290,299]],"SD":[[570,577]],"TN":[[370,385]],"TX":[[750,799],[885,885]],"UT":[[840,847]],"VT":[[50,54],[56,59]],"VA":[[201,201],[220,246]],"WA":[[980,986],[988,994]],"WV":[[247,268]],"WI":[[530,532],[534,535],[537,539],[541,549]],"WY":[[820,831],[833,834]]};

const US_ZIP = /^\d{5}(-\d{4})?$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const isEmail = (value) => EMAIL.test(String(value || '').trim());

const passwordIssue = (value) => {
  const v = String(value || '');
  if (v.length < 8) return 'Password must be at least 8 characters';
  if (!/[a-z]/.test(v)) return 'Password needs a lowercase letter';
  if (!/[A-Z]/.test(v)) return 'Password needs an uppercase letter';
  if (!/\d/.test(v) && !/[^A-Za-z0-9]/.test(v)) return 'Password needs a number or special symbol';
  return null;
};

const isUsPhone = (value) => {
  const d = String(value || '').replace(/\D/g, '');
  const national = d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(national);
};

const zipMatchesState = (zip, state) => {
  const ranges = ZIP3_RANGES[state];
  if (!ranges || !US_ZIP.test(String(zip).trim())) return false;
  const zip3 = Number(String(zip).trim().slice(0, 3));
  return ranges.some(([from, to]) => zip3 >= from && zip3 <= to);
};

function addressIssue(address, allowedCountries) {
  const a = address || {};
  const text = (v) => String(v || '').trim();
  const code = text(a.country || DEFAULT_COUNTRY).toUpperCase();
  const country = COUNTRIES[code];
  if (!country) return 'Choose a valid country';
  if (Array.isArray(allowedCountries) && allowedCountries.length && !allowedCountries.includes(code)) {
    return `We don't ship to ${country.name} yet`;
  }
  if (code !== 'US') return internationalAddressIssue(a, code, country);
  if (text(a.fullname).length < 2) return 'Recipient name is required';
  if (text(a.line1).length < 3) return 'Street address is required';
  if (text(a.city).length < 2) return 'City is required';
  if (!US_STATES[a.state]) return 'Choose a valid US state';
  if (!US_ZIP.test(text(a.pincode))) return 'Enter a valid 5-digit ZIP code';
  if (!zipMatchesState(a.pincode, a.state)) {
    return `ZIP code ${text(a.pincode)} doesn't match ${US_STATES[a.state]}`;
  }
  if (!isInternationalPhone(a.phone)) return 'Enter a valid phone number';
  return null;
}

function internationalAddressIssue(a, code, country) {
  const text = (v) => String(v || '').trim();
  if (text(a.fullname).length < 2) return 'Recipient name is required';
  if (text(a.line1).length < 3) return 'Street address is required';
  if (text(a.city).length < 2) return 'City is required';
  const states = STATE_CODES[code];
  if (states && !states.includes(text(a.state).toUpperCase())) return `Choose a valid ${code === 'CA' ? 'province' : 'state'}`;
  if (!country.postal.test(text(a.pincode))) return `Enter a valid ${country.postalLabel}`;
  const digits = text(a.phone).replace(/\D/g, '');
  const phoneOk = text(a.phone).startsWith('+') ? isInternationalPhone(a.phone) : digits.length >= 7 && digits.length <= 15;
  if (!phoneOk) return 'Enter a valid phone number';
  return null;
}

function isInternationalPhone(value) {
  const text = String(value || '').trim();
  const m = /^\+(\d{1,3})[\s-]?(.+)$/.exec(text);
  if (!m) return isUsPhone(text);
  const digits = m[2].replace(/\D/g, '');
  if (m[1] === '1') return isUsPhone(digits);
  return digits.length >= 6 && digits.length <= 14;
}

module.exports = { isInternationalPhone, US_STATES, isEmail, passwordIssue, isUsPhone, zipMatchesState, addressIssue };
