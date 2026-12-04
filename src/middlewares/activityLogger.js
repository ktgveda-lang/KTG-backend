'use strict';
const ActivityLog = require('@models/ActivityLog');

const SENSITIVE_KEYS = new Set([
  'password',
  'oldPassword',
  'newPassword',
  'confirmPassword',
  'razorpayKeySecret',
  'smtpPass',
  'auspostApiKey',
  'auspostPassword',
  'token',
  'otp',
]);

function sanitizePayload(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 2) return undefined;
  if (Array.isArray(obj)) return obj.slice(0, 10);
  const clean = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k)) {
      clean[k] = '••••••';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      clean[k] = sanitizePayload(v, depth + 1);
    } else if (typeof v === 'string' && v.length > 300) {
      clean[k] = `${v.slice(0, 300)}...`;
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

function resolveModule(urlPath) {
  const clean = String(urlPath || '').split('?')[0].replace(/^\/+/, '');
  const seg = clean.split('/')[0] || 'system';
  const map = {
    auth: 'auth',
    products: 'products',
    orders: 'orders',
    payments: 'payments',
    reviews: 'reviews',
    cms: 'cms',
    settings: 'settings',
    leads: 'leads',
    'contact-enquiries': 'contact-enquiries',
    'faq-questions': 'faq-questions',
    'contact-us': 'faq-questions',
    newsletter: 'newsletter',
    cart: 'cart',
    coupons: 'coupons',
  };
  return map[seg] || seg;
}

function resolveAction(method, urlPath) {
  const lower = String(urlPath || '').toLowerCase();
  if (lower.includes('/login')) return 'LOGIN';
  if (lower.includes('/logout')) return 'LOGOUT';
  if (lower.includes('/status')) return 'STATUS_CHANGE';
  if (lower.includes('/verify')) return 'PAYMENT_VERIFY';
  if (lower.includes('/subscribe')) return 'SUBSCRIBE';
  switch (method) {
    case 'POST':
      return 'CREATE';
    case 'PUT':
    case 'PATCH':
      return 'UPDATE';
    case 'DELETE':
      return 'DELETE';
    default:
      return method;
  }
}

function buildSummary(action, mod, urlPath, body) {
  const label = body?.name || body?.title || body?.reviewerName || body?.email || body?.orderNumber || '';
  const suffix = label ? ` (${String(label).slice(0, 60)})` : '';
  return `${action} on ${mod}${suffix} — ${String(urlPath || '').split('?')[0]}`;
}

module.exports = function activityLogger(req, res, next) {
  const method = String(req.method || 'GET').toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    return next();
  }

  const originalUrl = req.originalUrl || req.url || '';
  if (originalUrl.startsWith('/activities')) {
    return next();
  }

  res.on('finish', () => {
    try {
      const mod = resolveModule(originalUrl);
      const action = resolveAction(method, originalUrl);
      const user = req.user || null;
      const ip =
        (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
        req.ip ||
        req.socket?.remoteAddress ||
        '';

      ActivityLog.create({
        actor: user?._id || null,
        actorName: user?.fullname || req.body?.fullname || req.body?.email || 'Guest / System',
        actorEmail: user?.email || req.body?.email || '',
        actorRole: user?.role || 'guest',
        module: mod,
        action,
        method,
        path: originalUrl.split('?')[0],
        targetId: req.params?.id || req.body?.orderId || req.body?.productId || '',
        summary: buildSummary(action, mod, originalUrl, req.body),
        statusCode: res.statusCode,
        ipAddress: ip,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
        metadata: sanitizePayload(req.body),
      }).catch(() => {});
    } catch (_) {}
  });

  return next();
};
