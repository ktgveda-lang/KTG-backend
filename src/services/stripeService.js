'use strict';
const Stripe = require('stripe');
const log = require('@utils/paymentLog');

let stripe = null;
const getClient = async () => {
  if (!stripe) {
    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error('Card payments are not configured (STRIPE_SECRET_KEY is missing).');
    }
    stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { timeout: 20000, maxNetworkRetries: 2 });
  }
  return stripe;
};

const stripeFailure = (action, error) => {
  log.error('stripe request failed', { action, type: error.type, code: error.code, requestId: error.requestId });
  return error;
};

module.exports = {
  getOrCreateCustomer: async (email, metadata = {}) => {
    if (!email) throw new Error('Email is required to create/fetch Stripe customer');
    try {
      const client = await getClient();
      const customers = await client.customers.list({ email, limit: 1 });
      if (customers.data.length > 0) return customers.data[0].id;
      const customer = await client.customers.create({ email, metadata });
      return customer.id;
    } catch (error) {
      throw stripeFailure('customer', error);
    }
  },

  createClientIntent: async ({ amount, currency = 'usd', customerId, metadata = {}, idempotencyKey, receiptEmail }) => {
    if (typeof amount !== 'number' || !(amount > 0)) throw new Error('Amount must be a positive number');
    try {
      const client = await getClient();
      return await client.paymentIntents.create(
        {
          amount: Math.round(amount * 100),
          currency: String(currency).toLowerCase(),
          customer: customerId || undefined,
          receipt_email: receiptEmail || undefined,
          automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
          metadata,
          statement_descriptor_suffix: 'JR Security',
        },
        idempotencyKey ? { idempotencyKey } : undefined,
      );
    } catch (error) {
      throw stripeFailure('create_intent', error);
    }
  },

  retrieveIntent: async (paymentIntentId) => {
    try {
      const client = await getClient();
      return await client.paymentIntents.retrieve(paymentIntentId);
    } catch (error) {
      throw stripeFailure('retrieve_intent', error);
    }
  },

  refundIntent: async ({ paymentIntentId, amountCents, reason = 'requested_by_customer', metadata = {}, idempotencyKey }) => {
    if (!paymentIntentId) throw new Error('paymentIntentId is required for a refund');
    try {
      const client = await getClient();
      return await client.refunds.create(
        {
          payment_intent: paymentIntentId,
          ...(amountCents ? { amount: amountCents } : {}),
          reason,
          metadata,
        },
        idempotencyKey ? { idempotencyKey } : undefined,
      );
    } catch (error) {
      throw stripeFailure('refund', error);
    }
  },

  refundPaymentIntent: async (paymentIntentId, metadata = {}) =>
    module.exports.refundIntent({ paymentIntentId, metadata, idempotencyKey: `refund-${paymentIntentId}` }),

  verifyWebhookSignature: async (rawBody, signature) => {
    if (!signature) throw new Error('Stripe signature header missing');
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!webhookSecret) throw new Error('STRIPE_WEBHOOK_SECRET not configured');
    const client = await getClient();
    return client.webhooks.constructEvent(rawBody, signature, webhookSecret);
  },
};
