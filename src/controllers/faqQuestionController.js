'use strict';
const FaqQuestion = require('@models/FaqQuestion');
const response = require('@responses');
const customerMail = require('@lib/customerMail');
const { sendFaqAnswerEmail } = require('@services/emailService');
const { isInternationalPhone } = require('@lib/validators');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_MAX = 120;
const SUBJECT_MAX = 120;
const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const QUESTION_MAX = 2000;
const QUESTION_MIN = 5;
const ANSWER_MAX = 5000;
const DUPLICATE_WINDOW_MS = 5 * 60 * 1000;

const getClientIp = (req) =>
  (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
  req.ip ||
  req.socket?.remoteAddress ||
  '';

module.exports = {
  submit: async (req, res) => {
    try {
      const name = String(req.body?.name || '').trim();
      const email = String(req.body?.email || '')
        .trim()
        .toLowerCase();
      const question = String(req.body?.question || '').trim();
      const subject = String(req.body?.subject || '').trim();
      const phone = String(req.body?.phone || '').trim();

      if (!name) {
        return response.badReq(res, { message: 'Please enter your full name.' });
      }
      if (name.length > NAME_MAX) {
        return response.badReq(res, { message: 'Please enter a shorter name.' });
      }
      if (!email || !EMAIL_RE.test(email)) {
        return response.badReq(res, { message: 'Please enter a valid email address.' });
      }
      if (subject.length > SUBJECT_MAX) {
        return response.badReq(res, { message: 'Please keep the subject shorter.' });
      }
      if (phone && !isInternationalPhone(phone)) {
        return response.badReq(res, { message: 'Enter a valid phone number.' });
      }
      if (question.length < QUESTION_MIN) {
        return response.badReq(res, { message: 'Please enter your question.' });
      }
      if (question.length > QUESTION_MAX) {
        return response.badReq(res, {
          message: `Please keep your question under ${QUESTION_MAX} characters.`,
        });
      }

      const duplicate = await FaqQuestion.findOne({
        email,
        question,
        createdAt: { $gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
      });

      if (duplicate) {
        return response.ok(res, {
          message: "Thanks — we've already got your question and will reply within 24 hours.",
        });
      }

      await FaqQuestion.create({
        name,
        email,
        subject: subject || undefined,
        phone: phone || undefined,
        question,
        user: req.user?._id,
        source: String(req.body?.source || 'home-faq').trim() || 'home-faq',
        ipAddress: getClientIp(req),
        userAgent: String(req.headers['user-agent'] || '').slice(0, 500),
      });

      customerMail.faqReceived({ name, email, question });
      customerMail.adminNewQuestion({ name, email, question });

      return response.created(res, {
        message: 'Thanks for your question — we typically reply within 24 hours.',
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getAll: async (req, res) => {
    try {
      let { page = 1, limit = 20, status, search } = req.query;
      page = Math.max(parseInt(page) || 1, 1);
      limit = Math.min(Math.max(parseInt(limit) || 20, 1), 100);

      const filter = {};
      if (status && status !== 'all') filter.status = status;
      if (search) {
        const regex = { $regex: escapeRegex(search), $options: 'i' };
        filter.$or = [{ name: regex }, { email: regex }, { subject: regex }, { question: regex }];
      }

      const [questions, total, statusCounts] = await Promise.all([
        FaqQuestion.find(filter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .populate('answeredBy', 'fullname email')
          .populate('responses.sentBy', 'fullname email'),
        FaqQuestion.countDocuments(filter),
        FaqQuestion.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      ]);

      const counts = { all: 0, new: 0, read: 0, answered: 0, archived: 0 };
      statusCounts.forEach(({ _id, count }) => {
        if (_id in counts) counts[_id] = count;
        counts.all += count;
      });

      return response.ok(res, {
        data: questions,
        counts,
        pagination: { total, totalPages: Math.ceil(total / limit), currentPage: page, limit },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getById: async (req, res) => {
    try {
      const question = await FaqQuestion.findById(req.params.id)
        .populate('answeredBy', 'fullname email')
        .populate('responses.sentBy', 'fullname email');
      if (!question) return response.notFound(res, { message: 'Question not found' });
      return response.ok(res, { data: question });
    } catch (error) {
      return response.error(res, error);
    }
  },

  update: async (req, res) => {
    try {
      const { status, answer } = req.body;
      const update = {};

      if (status) {
        if (!['new', 'read', 'answered', 'archived'].includes(status)) {
          return response.badReq(res, {
            message: 'status must be new, read, answered or archived',
          });
        }
        update.status = status;
      }

      if (answer !== undefined) {
        const trimmed = String(answer).trim();
        update.answer = trimmed;
        if (trimmed) {
          update.answeredAt = new Date();
          update.answeredBy = req.user._id;
          if (!update.status) update.status = 'answered';
        }
      }

      if (!Object.keys(update).length) {
        return response.badReq(res, { message: 'Nothing to update' });
      }

      const question = await FaqQuestion.findByIdAndUpdate(
        req.params.id,
        { $set: update },
        { new: true, runValidators: true },
      ).populate('answeredBy', 'fullname email');

      if (!question) return response.notFound(res, { message: 'Question not found' });
      return response.ok(res, { message: 'Question updated', data: question });
    } catch (error) {
      return response.error(res, error);
    }
  },

  respond: async (req, res) => {
    try {
      const message = String(req.body?.message ?? req.body?.answer ?? '').trim();

      if (!message) {
        return response.badReq(res, { message: 'Please enter a response message.' });
      }
      if (message.length > ANSWER_MAX) {
        return response.badReq(res, {
          message: `Please keep your response under ${ANSWER_MAX} characters.`,
        });
      }

      const question = await FaqQuestion.findById(req.params.id);
      if (!question) return response.notFound(res, { message: 'Question not found' });

      if (!question.email || !EMAIL_RE.test(question.email)) {
        return response.badReq(res, {
          message: 'This question has no valid customer email to reply to.',
        });
      }

      let sentInfo = null;
      let emailError = null;
      try {
        sentInfo = await sendFaqAnswerEmail({
          name: question.name,
          email: question.email,
          question: question.question,
          answer: message,
        });
      } catch (err) {
        emailError = err?.message || 'Could not send the response email';
      }

      const now = new Date();
      question.responses.push({
        message,
        sentBy: req.user?._id,
        sentAt: now,
        emailStatus: emailError ? 'failed' : 'sent',
        emailMessageId: sentInfo?.messageId,
        emailError: emailError || undefined,
      });

      if (!emailError) {
        question.answer = message;
        question.answeredAt = now;
        question.answeredBy = req.user?._id;
        question.status = 'answered';
      }

      await question.save();
      await question.populate([
        { path: 'answeredBy', select: 'fullname email' },
        { path: 'responses.sentBy', select: 'fullname email' },
      ]);

      if (emailError) {
        return response.error(
          res,
          new Error(`Response saved, but the email could not be sent: ${emailError}`),
        );
      }

      return response.ok(res, {
        message: `Response sent to ${question.email}`,
        data: question,
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  remove: async (req, res) => {
    try {
      const question = await FaqQuestion.findByIdAndDelete(req.params.id);
      if (!question) return response.notFound(res, { message: 'Question not found' });
      return response.ok(res, { message: 'Question deleted' });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getUnreadCount: async (req, res) => {
    try {
      const count = await FaqQuestion.countDocuments({ status: 'new' });
      return response.ok(res, { data: { count } });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
