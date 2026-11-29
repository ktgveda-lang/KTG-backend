'use strict';

const validateStripeConfig = () => {
  if (!process.env.STRIPE_SECRET_KEY) {
    console.warn('! STRIPE_SECRET_KEY is not set — card payments are disabled');
    return;
  }

  const secretKeyRegex = /^sk_(test|live)_/;
  if (!secretKeyRegex.test(process.env.STRIPE_SECRET_KEY)) {
    throw new Error('STRIPE_SECRET_KEY is invalid. Must start with sk_test_ or sk_live_');
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    const message = 'STRIPE_WEBHOOK_SECRET is not set — Stripe webhooks cannot be verified, so card payments will not be confirmed reliably';
    if (process.env.NODE_ENV === 'production') throw new Error(message);
    console.warn(`! ${message}`);
  } else if (!/^whsec_/.test(webhookSecret)) {
    throw new Error('STRIPE_WEBHOOK_SECRET is invalid. Must start with whsec_');
  }

  const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY;
  if (publishableKey && !/^pk_(test|live)_/.test(publishableKey)) {
    throw new Error('STRIPE_PUBLISHABLE_KEY is invalid. Must start with pk_test_ or pk_live_');
  }
  if (publishableKey && publishableKey.slice(3, 7) !== process.env.STRIPE_SECRET_KEY.slice(3, 7)) {
    throw new Error('STRIPE_SECRET_KEY and STRIPE_PUBLISHABLE_KEY are from different modes (test vs live)');
  }

  console.log('✓ Stripe configuration validated');
};

const validateAllConfig = () => {
  try {
    validateStripeConfig();
    console.log('✓ All environment configurations validated');
  } catch (error) {
    console.error('Environment validation failed:', error.message);
    process.exit(1);
  }
};

module.exports = {
  validateStripeConfig,
  validateAllConfig
};
