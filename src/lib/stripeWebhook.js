'use strict';
const Payment = require('@models/Payment');
const state = require('@lib/paymentState');
const ledger = require('@utils/webhookIdempotency');
const log = require('@utils/paymentLog');

class RetryableWebhookError extends Error {}

const findByIntent = (intentId) => (intentId ? Payment.findOne({ gatewayPaymentId: intentId }) : null);

const findByCharge = async (charge) => {
  const byIntent = await findByIntent(typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id);
  if (byIntent) return byIntent;
  return charge.id ? Payment.findOne({ gatewayChargeId: charge.id }) : null;
};

const isOurs = (obj) => Boolean(obj?.metadata?.orderId);

const resolve = async (lookup, object, eventId) => {
  if (!isOurs(object)) return { ignore: 'not an app payment' };
  const payment = await lookup();
  if (!payment) throw new RetryableWebhookError(`No payment found for ${object.id} yet (event ${eventId})`);
  return { payment };
};

const HANDLERS = {
  'payment_intent.succeeded': async (event) => {
    const intent = event.data.object;
    const { payment, ignore } = await resolve(() => findByIntent(intent.id), intent, event.id);
    if (ignore) return { outcome: 'ignored' };
    return state.settleSucceeded(payment, intent);
  },
  'payment_intent.payment_failed': async (event) => {
    const intent = event.data.object;
    const { payment, ignore } = await resolve(() => findByIntent(intent.id), intent, event.id);
    if (ignore) return { outcome: 'ignored' };
    return state.settleFailed(payment, intent);
  },
  'payment_intent.processing': async (event) => {
    const intent = event.data.object;
    const { payment, ignore } = await resolve(() => findByIntent(intent.id), intent, event.id);
    if (ignore) return { outcome: 'ignored' };
    return state.settleProcessing(payment);
  },
  'payment_intent.canceled': async (event) => {
    const intent = event.data.object;
    const { payment, ignore } = await resolve(() => findByIntent(intent.id), intent, event.id);
    if (ignore) return { outcome: 'ignored' };
    return state.settleCanceled(payment);
  },
  'charge.refunded': async (event) => {
    const charge = event.data.object;
    const { payment, ignore } = await resolve(() => findByCharge(charge), charge, event.id);
    if (ignore) return { outcome: 'ignored' };
    return state.settleRefunded(payment, charge);
  },
  'charge.dispute.created': async (event) => handleDispute(event),
  'charge.dispute.closed': async (event) => handleDispute(event),
};

async function handleDispute(event) {
  const dispute = event.data.object;
  const intentId = typeof dispute.payment_intent === 'string' ? dispute.payment_intent : dispute.payment_intent?.id;
  const payment = (await findByIntent(intentId)) || (dispute.charge ? await Payment.findOne({ gatewayChargeId: dispute.charge }) : null);
  if (!payment) {
    log.warn('dispute for unknown payment', { disputeId: dispute.id });
    return { outcome: 'ignored' };
  }
  return state.settleDispute(payment, dispute);
}

const isForeign = (event) => {
  if (event.account) return true;
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (key.startsWith('sk_live_') && event.livemode === false) return true;
  if (key.startsWith('sk_test_') && event.livemode === true) return true;
  return false;
};

const processEvent = async (event) => {
  if (isForeign(event)) {
    log.warn('ignored event for another account or mode', { eventId: event.id, type: event.type });
    return { status: 200, outcome: 'ignored_foreign' };
  }

  const handler = HANDLERS[event.type];
  if (!handler) return { status: 200, outcome: 'unhandled' };

  const claim = await ledger.claimEvent(event.id, event.type);
  if (claim === ledger.DUPLICATE) return { status: 200, outcome: 'duplicate' };
  if (claim === ledger.BUSY) return { status: 409, outcome: 'busy' };

  try {
    const result = await handler(event);
    await ledger.completeEvent(event.id, result.outcome);
    log.info('event processed', { eventId: event.id, type: event.type, outcome: result.outcome });
    return { status: 200, outcome: result.outcome };
  } catch (error) {
    await ledger.failEvent(event.id, error).catch(() => {});
    log.error('event failed', { eventId: event.id, type: event.type, retryable: error instanceof RetryableWebhookError, error: error.message });
    return { status: 500, outcome: 'failed' };
  }
};

module.exports = { processEvent, RetryableWebhookError, HANDLERS };
