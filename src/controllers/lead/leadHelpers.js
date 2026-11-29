'use strict';

const normalizeMobile = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
};

const isValidMobile = (raw) => {
  const digits = normalizeMobile(raw);
  return digits.length >= 10 && digits.length <= 15;
};

const sanitizeText = (val, maxLen = 500) =>
  String(val ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);

/** Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) */
const safeCsvCell = (val) => {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
};

const generateLeadCode = () => {
  const rand = Math.floor(1000 + Math.random() * 9000);
  const ts = String(Date.now()).slice(-4);
  return `LD-${ts}${rand}`;
};

module.exports = {
  normalizeMobile,
  isValidMobile,
  sanitizeText,
  safeCsvCell,
  generateLeadCode,
};
