'use strict';

/**
 * Recursively strips keys starting with `$` or containing `.` from user-supplied
 * objects to prevent MongoDB NoSQL operator injection (e.g. `{ $ne: null }`).
 */
function stripOperators(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) stripOperators(obj[i]);
    return obj;
  }
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete obj[key];
    } else {
      stripOperators(obj[key]);
    }
  }
  return obj;
}

function sanitizeRequest(req, _res, next) {
  if (req.body) stripOperators(req.body);
  if (req.query) stripOperators(req.query);
  if (req.params) stripOperators(req.params);
  next();
}

module.exports = { sanitizeRequest, stripOperators };
