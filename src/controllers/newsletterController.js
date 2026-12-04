'use strict';
const NewsletterSubscriber = require('@models/NewsletterSubscriber');
const response = require('@responses');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

module.exports = {
  subscribe: async (req, res) => {
    try {
      const email = String(req.body?.email || '')
        .trim()
        .toLowerCase();

      if (!email || !EMAIL_RE.test(email)) {
        return response.badReq(res, { message: 'Please enter a valid email address.' });
      }

      const existing = await NewsletterSubscriber.findOne({ email });
      if (existing) {
        if (existing.status !== 'unsubscribed') {
          return response.conflict(res, {
            message: 'This email is already subscribed to our wellness updates.',
          });
        }
        existing.status = 'confirmed';
        existing.confirmedAt = new Date();
        existing.unsubscribedAt = undefined;
        await existing.save();
        return response.ok(res, {
          message: 'Welcome back! Your newsletter subscription is active.',
          data: { email: existing.email, status: existing.status },
        });
      }

      const subscriber = await NewsletterSubscriber.create({
        email,
        status: 'confirmed',
        confirmedAt: new Date(),
      });

      return response.created(res, {
        message: 'Subscribed! We will share Ayurvedic wellness updates with you.',
        data: { email: subscriber.email, status: subscriber.status },
      });
    } catch (error) {
      if (error.code === 11000) {
        return response.conflict(res, {
          message: 'This email is already subscribed to our wellness updates.',
        });
      }
      return response.error(res, error);
    }
  },
};
