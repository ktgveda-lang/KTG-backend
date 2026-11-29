'use strict';
const { LEAD_STATUSES, LEAD_SOURCES } = require('@models/Lead');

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

const buildLeadFilter = (query) => {
  const { search, status, source, product, assignedTo, dateFrom, dateTo } = query;
  const filter = { isArchived: { $ne: true } };

  if (status && LEAD_STATUSES.includes(status)) filter.status = status;
  if (source && LEAD_SOURCES.includes(source)) filter.source = source;
  if (product) {
    const safeProd = String(product).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.interestedProduct = { $regex: safeProd, $options: 'i' };
  }
  if (assignedTo) {
    filter.assignedTo = assignedTo === 'unassigned' ? null : assignedTo;
  }
  if (dateFrom || dateTo) {
    filter.createdAt = {};
    if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
    if (dateTo) {
      const end = new Date(dateTo);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }
  if (search) {
    const safe = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { fullname: { $regex: safe, $options: 'i' } },
      { mobile: { $regex: safe, $options: 'i' } },
      { email: { $regex: safe, $options: 'i' } },
      { leadCode: { $regex: safe, $options: 'i' } },
      { city: { $regex: safe, $options: 'i' } },
    ];
  }
  return filter;
};

module.exports = {
  normalizeMobile,
  isValidMobile,
  sanitizeText,
  safeCsvCell,
  generateLeadCode,
  buildLeadFilter,
};
