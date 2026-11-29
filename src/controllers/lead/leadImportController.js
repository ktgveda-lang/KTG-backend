'use strict';
const XLSX = require('xlsx');
const Lead = require('@models/Lead');
const { LEAD_SOURCES } = require('@models/Lead');
const LeadImportHistory = require('@models/LeadImportHistory');
const response = require('@responses');
const { isEmail } = require('@lib/validators');
const {
  normalizeMobile,
  isValidMobile,
  sanitizeText,
  safeCsvCell,
  generateLeadCode,
  buildLeadFilter,
} = require('./leadHelpers');

const parseWorkbookRows = (buffer) => {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return { headers: [], rows: [] };
  const sheet = wb.Sheets[sheetName];
  const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  const headers = raw.length ? Object.keys(raw[0]) : [];
  return { headers, rows: raw };
};

module.exports = {
  previewImport: async (req, res) => {
    try {
      if (!req.file) return response.badReq(res, { message: 'Please upload an Excel or CSV file' });
      const { headers, rows } = parseWorkbookRows(req.file.buffer);
      if (!rows.length) return response.badReq(res, { message: 'The uploaded file is empty' });

      let mapping = null;
      if (req.body.mapping) {
        try {
          mapping = JSON.parse(req.body.mapping);
        } catch {
          mapping = null;
        }
      }

      if (!mapping) {
        return response.ok(res, {
          data: { headers, totalRows: rows.length, previewRows: rows.slice(0, 8) },
        });
      }

      const mobiles = [];
      const emails = [];
      rows.forEach((r) => {
        const m = normalizeMobile(r[mapping.mobile]);
        const e = sanitizeText(r[mapping.email], 160).toLowerCase();
        if (m) mobiles.push(m);
        if (e) emails.push(e);
      });

      const existing = await Lead.find({
        isArchived: { $ne: true },
        $or: [
          ...(mobiles.length ? [{ mobile: { $in: mobiles } }] : []),
          ...(emails.length ? [{ email: { $in: emails } }] : []),
        ],
      }).select('mobile email');

      const existingMobiles = new Set(existing.map((x) => x.mobile));
      const existingEmails = new Set(existing.map((x) => x.email).filter(Boolean));
      const seenInFile = new Set();

      let validCount = 0;
      let invalidCount = 0;
      let duplicateCount = 0;
      const evaluatedRows = [];

      rows.forEach((r, idx) => {
        const name = sanitizeText(r[mapping.fullname], 120);
        const mobile = normalizeMobile(r[mapping.mobile]);
        const email = sanitizeText(r[mapping.email], 160).toLowerCase();

        let rowError = '';
        let isDuplicate = false;

        if (!name) rowError = 'Missing customer name';
        else if (!mobile) rowError = 'Missing mobile number';
        else if (!isValidMobile(mobile)) rowError = 'Invalid mobile number format';
        else if (email && !isEmail(email)) rowError = 'Invalid email format';

        if (!rowError) {
          if (existingMobiles.has(mobile) || (email && existingEmails.has(email)) || seenInFile.has(mobile)) {
            isDuplicate = true;
            duplicateCount += 1;
          } else {
            validCount += 1;
          }
          seenInFile.add(mobile);
        } else {
          invalidCount += 1;
        }

        if (idx < 15) {
          evaluatedRows.push({
            rowNumber: idx + 2,
            fullname: name,
            mobile,
            email,
            city: sanitizeText(r[mapping.city], 100),
            interestedProduct: sanitizeText(r[mapping.interestedProduct], 160),
            valid: !rowError,
            isDuplicate,
            error: rowError,
          });
        }
      });

      return response.ok(res, {
        data: { headers, totalRows: rows.length, validCount, invalidCount, duplicateCount, evaluatedRows },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  commitImport: async (req, res) => {
    try {
      if (!req.file) return response.badReq(res, { message: 'Please upload an Excel or CSV file' });
      let mapping = {};
      if (req.body.mapping) {
        try {
          mapping = JSON.parse(req.body.mapping);
        } catch {
          return response.badReq(res, { message: 'Invalid column mapping format' });
        }
      }
      const duplicateStrategy = ['skip', 'update', 'only_new'].includes(req.body.duplicateStrategy)
        ? req.body.duplicateStrategy
        : 'skip';

      const { rows } = parseWorkbookRows(req.file.buffer);
      if (!rows.length) return response.badReq(res, { message: 'The uploaded file is empty' });

      const mobiles = rows.map((r) => normalizeMobile(r[mapping.mobile])).filter(Boolean);
      const existing = await Lead.find({ isArchived: { $ne: true }, mobile: { $in: mobiles } }).select('_id mobile email');
      const existingByMobile = new Map(existing.map((x) => [x.mobile, x]));

      const ops = [];
      const errors = [];
      let successfulRows = 0;
      let updatedRows = 0;
      let skippedRows = 0;
      let duplicateRows = 0;
      const seenMobiles = new Set();

      rows.forEach((r, idx) => {
        const rowNum = idx + 2;
        const fullname = sanitizeText(r[mapping.fullname], 120);
        const mobile = normalizeMobile(r[mapping.mobile]);
        const email = sanitizeText(r[mapping.email], 160).toLowerCase();

        if (!fullname || !mobile || !isValidMobile(mobile) || (email && !isEmail(email))) {
          errors.push({
            row: rowNum,
            mobile: mobile || '',
            reason: !fullname
              ? 'Missing customer name'
              : !mobile
                ? 'Missing mobile number'
                : !isValidMobile(mobile)
                  ? 'Invalid mobile number'
                  : 'Invalid email address',
          });
          return;
        }

        const isDup = existingByMobile.has(mobile) || seenMobiles.has(mobile);
        seenMobiles.add(mobile);

        const payload = {
          fullname,
          mobile,
          alternateMobile: normalizeMobile(r[mapping.alternateMobile]),
          email,
          address: sanitizeText(r[mapping.address], 300),
          city: sanitizeText(r[mapping.city], 100),
          state: sanitizeText(r[mapping.state], 100),
          interestedProduct: sanitizeText(r[mapping.interestedProduct], 160),
          source: LEAD_SOURCES.includes(r[mapping.source]) ? r[mapping.source] : 'Excel Import',
          notes: sanitizeText(r[mapping.notes], 1000),
        };

        if (isDup) {
          duplicateRows += 1;
          if (duplicateStrategy === 'update' && existingByMobile.has(mobile)) {
            const target = existingByMobile.get(mobile);
            ops.push({
              updateOne: {
                filter: { _id: target._id },
                update: {
                  $set: payload,
                  $push: {
                    activities: {
                      $each: [{ type: 'Lead Imported', description: `Updated from Excel/CSV import (${req.file.originalname})`, actor: req.user._id, createdAt: new Date() }],
                      $position: 0,
                    },
                  },
                },
              },
            });
            updatedRows += 1;
          } else {
            skippedRows += 1;
          }
          return;
        }

        ops.push({
          insertOne: {
            document: {
              ...payload,
              leadCode: generateLeadCode(),
              status: 'New',
              activities: [{ type: 'Lead Imported', description: `Imported from ${req.file.originalname}`, actor: req.user._id, createdAt: new Date() }],
            },
          },
        });
        successfulRows += 1;
      });

      if (ops.length > 0) await Lead.bulkWrite(ops, { ordered: false });

      const history = await LeadImportHistory.create({
        fileName: req.file.originalname,
        importedBy: req.user._id,
        totalRows: rows.length,
        successfulRows,
        updatedRows,
        skippedRows,
        failedRows: errors.length,
        duplicateRows,
        duplicateStrategy,
        errors: errors.slice(0, 200),
      });

      return response.ok(res, {
        message: 'Import completed',
        data: {
          historyId: history._id,
          totalRows: rows.length,
          importedCount: successfulRows,
          updatedCount: updatedRows,
          skippedCount: skippedRows,
          failedCount: errors.length,
          duplicateCount: duplicateRows,
          errors,
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getImportHistory: async (_req, res) => {
    try {
      const history = await LeadImportHistory.find()
        .populate('importedBy', 'fullname email')
        .sort('-createdAt')
        .limit(50);
      return response.ok(res, { data: history });
    } catch (error) {
      return response.error(res, error);
    }
  },

  exportLeads: async (req, res) => {
    try {
      const filter = buildLeadFilter(req.query);
      if (req.query.ids) {
        const idList = String(req.query.ids).split(',').filter(Boolean);
        if (idList.length) filter._id = { $in: idList };
      }

      const leads = await Lead.find(filter).populate('assignedTo', 'fullname').sort('-createdAt').limit(5000);
      const headers = ['Lead ID', 'Customer Name', 'Mobile', 'Alternate Mobile', 'Email', 'City', 'State', 'Interested Product', 'Source', 'Status', 'Assigned To', 'Next Follow-up', 'Created Date'];
      const lines = [
        headers.map(safeCsvCell).join(','),
        ...leads.map((l) =>
          [
            l.leadCode || l._id,
            l.fullname,
            l.mobile,
            l.alternateMobile || '',
            l.email || '',
            l.city || '',
            l.state || '',
            l.interestedProduct || '',
            l.source,
            l.status,
            l.assignedTo?.fullname || 'Unassigned',
            l.nextFollowUpAt ? new Date(l.nextFollowUpAt).toISOString().split('T')[0] : '',
            l.createdAt ? new Date(l.createdAt).toISOString().split('T')[0] : '',
          ]
            .map(safeCsvCell)
            .join(','),
        ),
      ];

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="ktg-veda-leads.csv"');
      return res.status(200).send(lines.join('\n'));
    } catch (error) {
      return response.error(res, error);
    }
  },
};
