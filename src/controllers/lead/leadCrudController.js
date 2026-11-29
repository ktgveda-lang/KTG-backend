'use strict';
const mongoose = require('mongoose');
const Lead = require('@models/Lead');
const { LEAD_STATUSES, LEAD_SOURCES } = require('@models/Lead');
const User = require('@models/User');
const response = require('@responses');
const { isEmail } = require('@lib/validators');
const {
  normalizeMobile,
  isValidMobile,
  sanitizeText,
  generateLeadCode,
  buildLeadFilter,
} = require('./leadHelpers');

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
        Lead.countDocuments({ isArchived: { $ne: true }, followUpStatus: 'completed' }),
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
};
