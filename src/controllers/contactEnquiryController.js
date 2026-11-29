'use strict';
const mongoose = require('mongoose');
const ContactEnquiry = require('@models/ContactEnquiry');
const {
  ENQUIRY_TYPES,
  ENQUIRY_STATUSES,
  ENQUIRY_PRIORITIES,
} = require('@models/ContactEnquiry');
const response = require('@responses');
const { isEmail } = require('@lib/validators');
const { sanitizeText, safeCsvCell } = require('@controllers/lead/leadHelpers');

const isValidPhone = (v) => /^\+?\d{10,15}$/.test(String(v || '').replace(/[\s()-]/g, ''));
const isValidName = (v) => /^[a-zA-Z\s.'-]+$/.test(String(v || '').trim());

const buildEnquiryFilter = (query) => {
  const { search, status, enquiryType, priority, dateFrom, dateTo } = query;
  const filter = {};
  if (status && ENQUIRY_STATUSES.includes(status)) filter.status = status;
  if (enquiryType && ENQUIRY_TYPES.includes(enquiryType)) filter.enquiryType = enquiryType;
  if (priority && ENQUIRY_PRIORITIES.includes(priority)) filter.priority = priority;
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
      { name: { $regex: safe, $options: 'i' } },
      { email: { $regex: safe, $options: 'i' } },
      { phone: { $regex: safe, $options: 'i' } },
      { subject: { $regex: safe, $options: 'i' } },
    ];
  }
  return filter;
};

module.exports = {
  submit: async (req, res) => {
    try {
      const name = sanitizeText(req.body.name, 120);
      const email = sanitizeText(req.body.email, 160).toLowerCase();
      const phone = sanitizeText(req.body.phone, 25);
      const subject = sanitizeText(req.body.subject, 200);
      const message = sanitizeText(req.body.message, 3000);
      const enquiryType = ENQUIRY_TYPES.includes(req.body.enquiryType)
        ? req.body.enquiryType
        : 'General Enquiry';

      if (!name || name.length < 2 || !isValidName(name)) {
        return response.badReq(res, { message: 'Full name must be at least 2 letters with no numbers' });
      }
      if (!email || !isEmail(email)) {
        return response.badReq(res, { message: 'Enter a valid email address' });
      }
      if (!phone || !isValidPhone(phone)) {
        return response.badReq(res, { message: 'Enter a valid phone number' });
      }
      if (!subject || subject.length < 2) {
        return response.badReq(res, { message: 'Subject is required' });
      }
      if (!message || message.length < 10) {
        return response.badReq(res, { message: 'Message must be at least 10 characters' });
      }

      const enquiry = await ContactEnquiry.create({
        name,
        email,
        phone,
        subject,
        enquiryType,
        message,
        ipAddress: req.ip || '',
      });

      return response.created(res, {
        message: 'Thank you for contacting KTG Veda. Our team will respond shortly.',
        data: {
          _id: enquiry._id,
          name: enquiry.name,
          subject: enquiry.subject,
          enquiryType: enquiry.enquiryType,
          createdAt: enquiry.createdAt,
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getStats: async (_req, res) => {
    try {
      const [total, statusAgg] = await Promise.all([
        ContactEnquiry.countDocuments(),
        ContactEnquiry.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      ]);

      const byStatus = {};
      ENQUIRY_STATUSES.forEach((s) => (byStatus[s] = 0));
      statusAgg.forEach((row) => {
        byStatus[row._id] = row.count;
      });

      return response.ok(res, { data: { total, byStatus } });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getAll: async (req, res) => {
    try {
      let { page = 1, limit = 20, sortOrder = 'desc' } = req.query;
      page = Math.max(1, parseInt(page, 10) || 1);
      limit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

      const filter = buildEnquiryFilter(req.query);
      const sortDir = sortOrder === 'asc' ? 1 : -1;

      const [enquiries, total] = await Promise.all([
        ContactEnquiry.find(filter)
          .populate('assignedTo', 'fullname email')
          .sort({ createdAt: sortDir })
          .skip((page - 1) * limit)
          .limit(limit),
        ContactEnquiry.countDocuments(filter),
      ]);

      return response.ok(res, {
        data: enquiries,
        pagination: { total, totalPages: Math.ceil(total / limit), currentPage: page, limit },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getById: async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return response.badReq(res, { message: 'Invalid enquiry ID' });
      }
      const enquiry = await ContactEnquiry.findById(req.params.id).populate(
        'assignedTo',
        'fullname email',
      );
      if (!enquiry) return response.notFound(res, { message: 'Enquiry not found' });
      return response.ok(res, { data: enquiry });
    } catch (error) {
      return response.error(res, error);
    }
  },

  update: async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return response.badReq(res, { message: 'Invalid enquiry ID' });
      }
      const updates = {};
      if (req.body.status !== undefined) {
        if (!ENQUIRY_STATUSES.includes(req.body.status)) {
          return response.badReq(res, { message: 'Invalid status' });
        }
        updates.status = req.body.status;
      }
      if (req.body.priority !== undefined) {
        if (!ENQUIRY_PRIORITIES.includes(req.body.priority)) {
          return response.badReq(res, { message: 'Invalid priority' });
        }
        updates.priority = req.body.priority;
      }
      if (typeof req.body.adminNotes === 'string') {
        updates.adminNotes = sanitizeText(req.body.adminNotes, 2000);
      }
      if (req.body.assignedTo !== undefined) {
        updates.assignedTo = req.body.assignedTo || null;
      }

      const enquiry = await ContactEnquiry.findByIdAndUpdate(
        req.params.id,
        { $set: updates },
        { new: true },
      ).populate('assignedTo', 'fullname email');

      if (!enquiry) return response.notFound(res, { message: 'Enquiry not found' });
      return response.ok(res, { message: 'Enquiry updated', data: enquiry });
    } catch (error) {
      return response.error(res, error);
    }
  },

  remove: async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return response.badReq(res, { message: 'Invalid enquiry ID' });
      }
      const enquiry = await ContactEnquiry.findByIdAndDelete(req.params.id);
      if (!enquiry) return response.notFound(res, { message: 'Enquiry not found' });
      return response.ok(res, { message: 'Enquiry deleted' });
    } catch (error) {
      return response.error(res, error);
    }
  },

  exportCsv: async (req, res) => {
    try {
      const filter = buildEnquiryFilter(req.query);
      const enquiries = await ContactEnquiry.find(filter).sort('-createdAt').limit(5000);

      const headers = [
        'ID',
        'Name',
        'Email',
        'Phone',
        'Subject',
        'Enquiry Type',
        'Status',
        'Priority',
        'Message',
        'Submitted At',
      ];
      const lines = [
        headers.map(safeCsvCell).join(','),
        ...enquiries.map((q) =>
          [
            q._id,
            q.name,
            q.email,
            q.phone,
            q.subject,
            q.enquiryType,
            q.status,
            q.priority,
            q.message,
            q.createdAt ? new Date(q.createdAt).toISOString() : '',
          ]
            .map(safeCsvCell)
            .join(','),
        ),
      ];

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="ktg-veda-enquiries.csv"');
      return res.status(200).send(lines.join('\n'));
    } catch (error) {
      return response.error(res, error);
    }
  },
};
