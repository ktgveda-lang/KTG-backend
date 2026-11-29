'use strict';
const mongoose = require('mongoose');
const XLSX = require('xlsx');
const Lead = require('@models/Lead');
const { LEAD_STATUSES, LEAD_SOURCES, CALL_OUTCOMES } = require('@models/Lead');
const LeadImportHistory = require('@models/LeadImportHistory');
const User = require('@models/User');
const response = require('@responses');
const { isEmail } = require('@lib/validators');
const {
  normalizeMobile,
  isValidMobile,
  sanitizeText,
  safeCsvCell,
  generateLeadCode,
} = require('./lead/leadHelpers');

const buildLeadFilter = (query) => {
  const {
    search,
    status,
    source,
    product,
    assignedTo,
    dateFrom,
    dateTo,
  } = query;

  const filter = { isArchived: { $ne: true } };

  if (status && LEAD_STATUSES.includes(status)) {
    filter.status = status;
  }
  if (source && LEAD_SOURCES.includes(source)) {
    filter.source = source;
  }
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
  getStats: async (_req, res) => {
    try {
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

      const [
        total,
        statusAgg,
        todayFollowUps,
        upcomingFollowUps,
        overdueFollowUps,
        completedFollowUps,
        recentLeads,
        admins,
      ] = await Promise.all([
        Lead.countDocuments({ isArchived: { $ne: true } }),
        Lead.aggregate([
          { $match: { isArchived: { $ne: true } } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        Lead.countDocuments({
          isArchived: { $ne: true },
          followUpStatus: 'scheduled',
          nextFollowUpAt: { $gte: startOfToday, $lte: endOfToday },
        }),
        Lead.countDocuments({
          isArchived: { $ne: true },
          followUpStatus: 'scheduled',
          nextFollowUpAt: { $gt: endOfToday },
        }),
        Lead.countDocuments({
          isArchived: { $ne: true },
          followUpStatus: 'scheduled',
          nextFollowUpAt: { $lt: startOfToday },
        }),
        Lead.countDocuments({
          isArchived: { $ne: true },
          followUpStatus: 'completed',
        }),
        Lead.find({ isArchived: { $ne: true } })
          .sort('-updatedAt')
          .limit(6)
          .select('leadCode fullname status activities updatedAt'),
        User.find({ role: { $in: ['admin', 'superadmin', 'manager'] }, status: 'active' })
          .select('fullname email role')
          .sort('fullname'),
      ]);

      const byStatus = {};
      LEAD_STATUSES.forEach((s) => (byStatus[s] = 0));
      statusAgg.forEach((row) => {
        byStatus[row._id] = row.count;
      });

      return response.ok(res, {
        data: {
          total,
          byStatus,
          followUps: {
            today: todayFollowUps,
            upcoming: upcomingFollowUps,
            overdue: overdueFollowUps,
            completed: completedFollowUps,
          },
          recentLeads,
          admins,
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getAll: async (req, res) => {
    try {
      let { page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;
      page = Math.max(1, parseInt(page, 10) || 1);
      limit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

      const filter = buildLeadFilter(req.query);
      const allowedSorts = ['createdAt', 'fullname', 'status', 'nextFollowUpAt', 'lastContactedAt'];
      const sortField = allowedSorts.includes(sortBy) ? sortBy : 'createdAt';
      const sortDir = sortOrder === 'asc' ? 1 : -1;

      const [leads, total] = await Promise.all([
        Lead.find(filter)
          .populate('assignedTo', 'fullname email')
          .sort({ [sortField]: sortDir })
          .skip((page - 1) * limit)
          .limit(limit),
        Lead.countDocuments(filter),
      ]);

      return response.ok(res, {
        data: leads,
        pagination: { total, totalPages: Math.ceil(total / limit), currentPage: page, limit },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getById: async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return response.badReq(res, { message: 'Invalid lead ID' });
      }
      const lead = await Lead.findById(req.params.id)
        .populate('assignedTo', 'fullname email role')
        .populate('statusHistory.changedBy', 'fullname email')
        .populate('callLogs.calledBy', 'fullname email')
        .populate('activities.actor', 'fullname email')
        .populate('followUps.assignedTo', 'fullname email')
        .populate('conversion.linkedUser', 'fullname email phone');

      if (!lead) return response.notFound(res, { message: 'Lead not found' });
      return response.ok(res, { data: lead });
    } catch (error) {
      return response.error(res, error);
    }
  },

  create: async (req, res) => {
    try {
      const fullname = sanitizeText(req.body.fullname, 120);
      const mobile = normalizeMobile(req.body.mobile);
      const alternateMobile = normalizeMobile(req.body.alternateMobile);
      const email = sanitizeText(req.body.email, 160).toLowerCase();

      if (!fullname || fullname.length < 2) {
        return response.badReq(res, { message: 'Customer name must be at least 2 characters' });
      }
      if (!isValidMobile(mobile)) {
        return response.badReq(res, { message: 'Enter a valid 10–15 digit mobile number' });
      }
      if (email && !isEmail(email)) {
        return response.badReq(res, { message: 'Enter a valid email address' });
      }

      const duplicate = await Lead.findOne({
        isArchived: { $ne: true },
        $or: [{ mobile }, ...(email ? [{ email }] : [])],
      });
      if (duplicate) {
        return response.badReq(res, {
          message: `A lead with this mobile or email already exists (${duplicate.leadCode || duplicate.fullname})`,
        });
      }

      const status = LEAD_STATUSES.includes(req.body.status) ? req.body.status : 'New';
      const source = LEAD_SOURCES.includes(req.body.source) ? req.body.source : 'Manual Entry';

      const lead = await Lead.create({
        leadCode: generateLeadCode(),
        fullname,
        mobile,
        alternateMobile,
        email,
        address: sanitizeText(req.body.address, 300),
        city: sanitizeText(req.body.city, 100),
        state: sanitizeText(req.body.state, 100),
        postalCode: sanitizeText(req.body.postalCode, 20),
        interestedProduct: sanitizeText(req.body.interestedProduct, 160),
        source,
        status,
        assignedTo: req.body.assignedTo || null,
        notes: sanitizeText(req.body.notes, 1000),
        activities: [
          {
            type: 'Lead Created',
            description: `Lead created manually (${source})`,
            actor: req.user._id,
          },
        ],
      });

      return response.created(res, { message: 'Lead created successfully', data: lead });
    } catch (error) {
      return response.error(res, error);
    }
  },

  update: async (req, res) => {
    try {
      const lead = await Lead.findById(req.params.id);
      if (!lead) return response.notFound(res, { message: 'Lead not found' });

      const fields = ['fullname', 'address', 'city', 'state', 'postalCode', 'interestedProduct', 'notes'];
      fields.forEach((f) => {
        if (typeof req.body[f] === 'string') lead[f] = sanitizeText(req.body[f], 1000);
      });
      if (typeof req.body.mobile === 'string') {
        const m = normalizeMobile(req.body.mobile);
        if (!isValidMobile(m)) return response.badReq(res, { message: 'Invalid mobile number' });
        lead.mobile = m;
      }
      if (typeof req.body.alternateMobile === 'string') {
        lead.alternateMobile = normalizeMobile(req.body.alternateMobile);
      }
      if (typeof req.body.email === 'string') {
        const e = sanitizeText(req.body.email, 160).toLowerCase();
        if (e && !isEmail(e)) return response.badReq(res, { message: 'Invalid email address' });
        lead.email = e;
      }
      if (req.body.source && LEAD_SOURCES.includes(req.body.source)) {
        lead.source = req.body.source;
      }
      if (req.body.assignedTo !== undefined) {
        lead.assignedTo = req.body.assignedTo || null;
        lead.activities.unshift({
          type: 'Lead Assigned',
          description: req.body.assignedTo ? 'Lead assigned to admin' : 'Lead unassigned',
          actor: req.user._id,
        });
      }

      lead.activities.unshift({
        type: 'Lead Updated',
        description: 'Lead details updated',
        actor: req.user._id,
      });

      await lead.save();
      return response.ok(res, { message: 'Lead updated successfully', data: lead });
    } catch (error) {
      return response.error(res, error);
    }
  },

  updateStatus: async (req, res) => {
    try {
      const { status, reason = '' } = req.body;
      if (!LEAD_STATUSES.includes(status)) {
        return response.badReq(res, { message: 'Invalid lead status' });
      }

      const lead = await Lead.findById(req.params.id);
      if (!lead) return response.notFound(res, { message: 'Lead not found' });

      const prev = lead.status;
      if (prev !== status) {
        lead.status = status;
        lead.statusHistory.unshift({
          fromStatus: prev,
          toStatus: status,
          reason: sanitizeText(reason, 300),
          changedBy: req.user._id,
        });
        lead.activities.unshift({
          type: 'Status Changed',
          description: `Status changed from ${prev} to ${status}${reason ? ` (${sanitizeText(reason, 120)})` : ''}`,
          actor: req.user._id,
        });
        await lead.save();
      }

      return response.ok(res, { message: `Lead status updated to ${status}`, data: lead });
    } catch (error) {
      return response.error(res, error);
    }
  },

  logCall: async (req, res) => {
    try {
      const { outcome, notes = '', nextStatus, nextFollowUpDate, nextFollowUpTime = '' } = req.body;
      if (!CALL_OUTCOMES.includes(outcome)) {
        return response.badReq(res, { message: 'Invalid call outcome' });
      }

      const lead = await Lead.findById(req.params.id);
      if (!lead) return response.notFound(res, { message: 'Lead not found' });

      const now = new Date();
      const followUpAt = nextFollowUpDate ? new Date(nextFollowUpDate) : null;

      lead.lastContactedAt = now;
      lead.callLogs.unshift({
        outcome,
        notes: sanitizeText(notes, 500),
        calledBy: req.user._id,
        calledAt: now,
        nextFollowUpAt: followUpAt,
      });

      lead.activities.unshift({
        type: outcome === 'Connected' ? 'Call Connected' : 'Call Attempted',
        description: `Call outcome: ${outcome}${notes ? ` — ${sanitizeText(notes, 160)}` : ''}`,
        actor: req.user._id,
      });

      if (nextStatus && LEAD_STATUSES.includes(nextStatus) && nextStatus !== lead.status) {
        const prev = lead.status;
        lead.status = nextStatus;
        lead.statusHistory.unshift({
          fromStatus: prev,
          toStatus: nextStatus,
          reason: `Call outcome: ${outcome}`,
          changedBy: req.user._id,
        });
        lead.activities.unshift({
          type: 'Status Changed',
          description: `Status updated from ${prev} to ${nextStatus}`,
          actor: req.user._id,
        });
      }

      if (followUpAt) {
        lead.nextFollowUpAt = followUpAt;
        lead.followUpTime = sanitizeText(nextFollowUpTime, 20);
        lead.followUpStatus = 'scheduled';
        lead.followUps.unshift({
          date: followUpAt,
          time: lead.followUpTime,
          notes: sanitizeText(notes, 300),
          status: 'scheduled',
          assignedTo: lead.assignedTo || req.user._id,
          createdBy: req.user._id,
        });
        lead.activities.unshift({
          type: 'Follow-up Scheduled',
          description: `Follow-up scheduled for ${followUpAt.toLocaleDateString()}`,
          actor: req.user._id,
        });
      }

      await lead.save();
      return response.ok(res, { message: 'Call log saved', data: lead });
    } catch (error) {
      return response.error(res, error);
    }
  },

  addNote: async (req, res) => {
    try {
      const note = sanitizeText(req.body.note, 1000);
      if (!note) return response.badReq(res, { message: 'Note is required' });

      const lead = await Lead.findById(req.params.id);
      if (!lead) return response.notFound(res, { message: 'Lead not found' });

      lead.notes = lead.notes ? `${lead.notes}\n${note}` : note;
      lead.activities.unshift({
        type: 'Notes Added',
        description: note,
        actor: req.user._id,
      });
      await lead.save();
      return response.ok(res, { message: 'Note added', data: lead });
    } catch (error) {
      return response.error(res, error);
    }
  },

  scheduleFollowUp: async (req, res) => {
    try {
      const { date, time = '', notes = '' } = req.body;
      if (!date) return response.badReq(res, { message: 'Follow-up date is required' });

      const lead = await Lead.findById(req.params.id);
      if (!lead) return response.notFound(res, { message: 'Lead not found' });

      const dt = new Date(date);
      lead.nextFollowUpAt = dt;
      lead.followUpTime = sanitizeText(time, 20);
      lead.followUpStatus = 'scheduled';
      lead.followUps.unshift({
        date: dt,
        time: lead.followUpTime,
        notes: sanitizeText(notes, 400),
        status: 'scheduled',
        assignedTo: lead.assignedTo || req.user._id,
        createdBy: req.user._id,
      });
      lead.activities.unshift({
        type: 'Follow-up Scheduled',
        description: `Follow-up scheduled for ${dt.toLocaleDateString()}${time ? ` at ${time}` : ''}`,
        actor: req.user._id,
      });

      await lead.save();
      return response.ok(res, { message: 'Follow-up scheduled', data: lead });
    } catch (error) {
      return response.error(res, error);
    }
  },

  updateFollowUpStatus: async (req, res) => {
    try {
      const { status, date, time } = req.body;
      if (!['scheduled', 'completed', 'missed'].includes(status)) {
        return response.badReq(res, { message: 'Invalid follow-up status' });
      }

      const lead = await Lead.findById(req.params.id);
      if (!lead) return response.notFound(res, { message: 'Lead not found' });

      const item = lead.followUps.id(req.params.followUpId);
      if (!item) return response.notFound(res, { message: 'Follow-up not found' });

      item.status = status;
      if (status === 'completed') item.completedAt = new Date();
      if (date) {
        item.date = new Date(date);
        lead.nextFollowUpAt = item.date;
      }
      if (typeof time === 'string') {
        item.time = sanitizeText(time, 20);
        lead.followUpTime = item.time;
      }
      lead.followUpStatus = status;

      lead.activities.unshift({
        type: status === 'completed' ? 'Follow-up Completed' : 'Follow-up Scheduled',
        description: `Follow-up marked as ${status}`,
        actor: req.user._id,
      });

      await lead.save();
      return response.ok(res, { message: `Follow-up marked as ${status}`, data: lead });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getFollowUps: async (req, res) => {
    try {
      const { filter: type = 'all' } = req.query;
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

      const query = { isArchived: { $ne: true }, nextFollowUpAt: { $ne: null } };
      if (type === 'today') {
        query.followUpStatus = 'scheduled';
        query.nextFollowUpAt = { $gte: startOfToday, $lte: endOfToday };
      } else if (type === 'upcoming') {
        query.followUpStatus = 'scheduled';
        query.nextFollowUpAt = { $gt: endOfToday };
      } else if (type === 'overdue') {
        query.followUpStatus = 'scheduled';
        query.nextFollowUpAt = { $lt: startOfToday };
      } else if (type === 'completed') {
        query.followUpStatus = 'completed';
      }

      const leads = await Lead.find(query)
        .populate('assignedTo', 'fullname email')
        .sort('nextFollowUpAt')
        .limit(100);

      return response.ok(res, { data: leads });
    } catch (error) {
      return response.error(res, error);
    }
  },

  convertLead: async (req, res) => {
    try {
      const { notes = '', purchasedProduct = '' } = req.body;
      const lead = await Lead.findById(req.params.id);
      if (!lead) return response.notFound(res, { message: 'Lead not found' });

      const existingCustomer = await User.findOne({
        $or: [
          ...(lead.email ? [{ email: lead.email }] : []),
          { phone: lead.mobile },
        ],
      }).select('_id fullname email');

      const prev = lead.status;
      lead.status = 'Converted';
      lead.conversion = {
        convertedAt: new Date(),
        notes: sanitizeText(notes, 500),
        purchasedProduct: sanitizeText(purchasedProduct, 160) || lead.interestedProduct,
        linkedUser: existingCustomer?._id || null,
        convertedBy: req.user._id,
      };
      if (prev !== 'Converted') {
        lead.statusHistory.unshift({
          fromStatus: prev,
          toStatus: 'Converted',
          reason: sanitizeText(notes, 200) || 'Converted to customer',
          changedBy: req.user._id,
        });
      }
      lead.activities.unshift({
        type: 'Lead Converted',
        description: existingCustomer
          ? `Converted & linked to existing customer (${existingCustomer.email})`
          : 'Lead marked as Converted',
        actor: req.user._id,
      });

      await lead.save();
      return response.ok(res, { message: 'Lead converted successfully', data: lead });
    } catch (error) {
      return response.error(res, error);
    }
  },

  bulkAction: async (req, res) => {
    try {
      const { ids = [], action, status, assignedTo } = req.body;
      if (!Array.isArray(ids) || ids.length === 0) {
        return response.badReq(res, { message: 'Select at least one lead' });
      }

      if (action === 'status') {
        if (!LEAD_STATUSES.includes(status)) {
          return response.badReq(res, { message: 'Invalid status' });
        }
        await Lead.updateMany(
          { _id: { $in: ids } },
          {
            $set: { status },
            $push: {
              activities: {
                $each: [
                  {
                    type: 'Status Changed',
                    description: `Bulk status updated to ${status}`,
                    actor: req.user._id,
                    createdAt: new Date(),
                  },
                ],
                $position: 0,
              },
            },
          },
        );
        return response.ok(res, { message: `Updated ${ids.length} leads to ${status}` });
      }

      if (action === 'assign') {
        await Lead.updateMany(
          { _id: { $in: ids } },
          {
            $set: { assignedTo: assignedTo || null },
            $push: {
              activities: {
                $each: [
                  {
                    type: 'Lead Assigned',
                    description: assignedTo ? 'Bulk assigned to admin' : 'Bulk unassigned',
                    actor: req.user._id,
                    createdAt: new Date(),
                  },
                ],
                $position: 0,
              },
            },
          },
        );
        return response.ok(res, { message: `Updated assignment for ${ids.length} leads` });
      }

      if (action === 'archive') {
        if (!['admin', 'superadmin'].includes(req.user.role)) {
          return response.unAuthorize(res, { message: 'Insufficient permissions' });
        }
        await Lead.updateMany({ _id: { $in: ids } }, { $set: { isArchived: true } });
        return response.ok(res, { message: `Archived ${ids.length} leads` });
      }

      return response.badReq(res, { message: 'Unsupported bulk action' });
    } catch (error) {
      return response.error(res, error);
    }
  },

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
          data: {
            headers,
            totalRows: rows.length,
            previewRows: rows.slice(0, 8),
          },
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
        data: {
          headers,
          totalRows: rows.length,
          validCount,
          invalidCount,
          duplicateCount,
          evaluatedRows,
        },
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
      const existing = await Lead.find({
        isArchived: { $ne: true },
        mobile: { $in: mobiles },
      }).select('_id mobile email');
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
                      $each: [
                        {
                          type: 'Lead Imported',
                          description: `Updated from Excel/CSV import (${req.file.originalname})`,
                          actor: req.user._id,
                          createdAt: new Date(),
                        },
                      ],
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
              activities: [
                {
                  type: 'Lead Imported',
                  description: `Imported from ${req.file.originalname}`,
                  actor: req.user._id,
                  createdAt: new Date(),
                },
              ],
            },
          },
        });
        successfulRows += 1;
      });

      if (ops.length > 0) {
        await Lead.bulkWrite(ops, { ordered: false });
      }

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

      const leads = await Lead.find(filter)
        .populate('assignedTo', 'fullname')
        .sort('-createdAt')
        .limit(5000);

      const headers = [
        'Lead ID',
        'Customer Name',
        'Mobile',
        'Alternate Mobile',
        'Email',
        'City',
        'State',
        'Interested Product',
        'Source',
        'Status',
        'Assigned To',
        'Next Follow-up',
        'Created Date',
      ];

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
