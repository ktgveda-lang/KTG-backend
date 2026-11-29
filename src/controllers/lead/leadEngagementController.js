'use strict';
const Lead = require('@models/Lead');
const { LEAD_STATUSES, CALL_OUTCOMES } = require('@models/Lead');
const User = require('@models/User');
const response = require('@responses');
const { sanitizeText } = require('./leadHelpers');

module.exports = {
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
      lead.activities.unshift({ type: 'Notes Added', description: note, actor: req.user._id });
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
        $or: [...(lead.email ? [{ email: lead.email }] : []), { phone: lead.mobile }],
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
        if (!LEAD_STATUSES.includes(status)) return response.badReq(res, { message: 'Invalid status' });
        await Lead.updateMany(
          { _id: { $in: ids } },
          {
            $set: { status },
            $push: {
              activities: {
                $each: [{ type: 'Status Changed', description: `Bulk status updated to ${status}`, actor: req.user._id, createdAt: new Date() }],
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
                $each: [{ type: 'Lead Assigned', description: assignedTo ? 'Bulk assigned to admin' : 'Bulk unassigned', actor: req.user._id, createdAt: new Date() }],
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
};
