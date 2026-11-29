'use strict';

module.exports = {
  getErrorResponse: (error) => {
    if (error.type === 'StripeCardError') {
      return {
        statusCode: 400,
        message: 'Card declined. Please check your card details.',
        code: error.code,
        userMessage: getCardErrorMessage(error.code)
      };
    }

    if (error.type === 'StripeRateLimitError') {
      return {
        statusCode: 429,
        message: 'Too many requests. Please try again later.',
        code: 'rate_limit_error'
      };
    }

    if (error.type === 'StripeInvalidRequestError') {
      return {
        statusCode: 400,
        message: error.message,
        code: 'invalid_request_error'
      };
    }

    if (error.type === 'StripeAPIError') {
      return {
        statusCode: 502,
        message: 'Payment service temporarily unavailable. Please try again.',
        code: 'api_error'
      };
    }

    if (error.type === 'StripeConnectionError') {
      return {
        statusCode: 503,
        message: 'Network error. Please try again.',
        code: 'connection_error'
      };
    }

    return {
      statusCode: 500,
      message: 'An error occurred processing your payment.',
      code: 'unknown_error'
    };
  },

  handleWebhookSignatureError: (error) => {
    if (error.message.includes('No matching signature found')) {
      return {
        statusCode: 401,
        message: 'Invalid webhook signature',
        code: 'invalid_signature'
      };
    }

    if (error.message.includes('Timestamp outside')) {
      return {
        statusCode: 401,
        message: 'Webhook timestamp outside tolerance window',
        code: 'timestamp_expired'
      };
    }

    return {
      statusCode: 400,
      message: 'Webhook signature verification failed',
      code: 'signature_error'
    };
  },

  isRetryableError: (error) => {
    const retryableErrors = [
      'StripeRateLimitError',
      'StripeConnectionError',
      'StripeAPIError'
    ];
    return retryableErrors.includes(error.type);
  }
};

function getCardErrorMessage(code) {
  const cardErrorMessages = {
    'card_declined': 'Your card was declined. Please try another payment method.',
    'expired_card': 'Your card has expired. Please use another card.',
    'incorrect_cvc': 'Your card\'s security code is invalid.',
    'processing_error': 'An error occurred processing your card. Please try again.',
    'insufficient_funds': 'Your card has insufficient funds.',
    'lost_card': 'This card has been reported lost.',
    'stolen_card': 'This card has been reported stolen.',
    'blocked_card': 'This card cannot be used for this purchase.'
  };

  return cardErrorMessages[code] || 'Your card was declined. Please try another payment method.';
}
