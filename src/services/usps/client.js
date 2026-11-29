'use strict';
const endpoints = require('./endpoints');
const log = require('@utils/paymentLog');

const TIMEOUT_MS = 10000;
const TOKEN_MARGIN_MS = 60 * 1000;
const BREAKER_THRESHOLD = 5;
const BREAKER_OPEN_MS = 60 * 1000;
const DEFAULT_COOLDOWN_MS = 60 * 1000;

class UspsError extends Error {
  constructor(message, { status = 0, code = 'usps_error', retryable = false, details } = {}) {
    super(message);
    this.name = 'UspsError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.details = details;
  }
}

const isProduction = () => String(process.env.USPS_ENV || '').toLowerCase() === 'production';
const baseUrl = () => (process.env.USPS_BASE_URL || (isProduction() ? 'https://apis.usps.com' : 'https://apis-tem.usps.com')).replace(/\/$/, '');
const isConfigured = () => Boolean(process.env.USPS_CLIENT_ID && process.env.USPS_CLIENT_SECRET);

let fetchImpl = (...args) => fetch(...args);
let token = null;
let tokenPromise = null;
let failures = 0;
let breakerOpenUntil = 0;
let cooldownUntil = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function timedFetch(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } catch (error) {
    throw new UspsError(error.name === 'AbortError' ? 'USPS did not answer in time' : 'Could not reach USPS', { code: error.name === 'AbortError' ? 'timeout' : 'network', retryable: true });
  } finally {
    clearTimeout(timer);
  }
}

const parseText = (text) => {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    return { raw: text };
  }
};
const parse = async (res) => parseText(await res.text());

const errorFrom = (status, body) => {
  const detail = body?.error || body || {};
  const message = detail.message || detail.error_description || detail.description || body?.message || `USPS answered ${status}`;
  return new UspsError(String(message).slice(0, 300), { status, code: String(detail.code || detail.error || `http_${status}`), retryable: status >= 500, details: body });
};

async function fetchToken() {
  if (!isConfigured()) throw new UspsError('USPS is not configured (USPS_CLIENT_ID / USPS_CLIENT_SECRET are missing)', { code: 'not_configured' });
  const res = await timedFetch(`${baseUrl()}${endpoints.token}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ grant_type: 'client_credentials', client_id: process.env.USPS_CLIENT_ID, client_secret: process.env.USPS_CLIENT_SECRET }),
  });
  const body = await parse(res);
  if (!res.ok || !body?.access_token) {
    const error = errorFrom(res.status, body);
    throw new UspsError(`USPS refused the credentials: ${error.message}`, { status: res.status, code: 'auth_failed', retryable: res.status >= 500, details: body });
  }
  const seconds = Number(body.expires_in) || 3600;
  token = { value: body.access_token, expiresAt: Date.now() + seconds * 1000 };
  return token.value;
}

async function getToken() {
  if (token && token.expiresAt - TOKEN_MARGIN_MS > Date.now()) return token.value;
  if (!tokenPromise) tokenPromise = fetchToken().finally(() => (tokenPromise = null));
  return tokenPromise;
}

const withQuery = (path, query) => {
  const params = new URLSearchParams();
  Object.entries(query || {}).forEach(([k, v]) => v !== undefined && v !== null && v !== '' && params.set(k, String(v)));
  return params.size ? `${path}?${params}` : path;
};

async function request(method, path, opts = {}, attempt = 0, refreshed = false) {
  const { query, body, headers, noRetry = false, raw = false } = opts;
  if (Date.now() < breakerOpenUntil) throw new UspsError('USPS is temporarily unavailable', { code: 'circuit_open', retryable: true });
  if (Date.now() < cooldownUntil) throw new UspsError('USPS rate limit reached, backing off', { status: 429, code: 'rate_limited', retryable: true });

  const bearer = await getToken();
  let res;
  try {
    res = await timedFetch(`${baseUrl()}${withQuery(path, query)}`, {
      method,
      headers: { Authorization: `Bearer ${bearer}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    failures += 1;
    if (failures >= BREAKER_THRESHOLD) breakerOpenUntil = Date.now() + BREAKER_OPEN_MS;
    if (attempt < 1 && !noRetry) {
      await sleep(300);
      return request(method, path, opts, attempt + 1, refreshed);
    }
    throw error;
  }

  if (res.status === 401 && !refreshed) {
    token = null;
    return request(method, path, opts, attempt, true);
  }
  if (res.status === 429) {
    const wait = (Number(res.headers.get('retry-after')) || 0) * 1000 || DEFAULT_COOLDOWN_MS;
    cooldownUntil = Date.now() + wait;
    log.warn('usps rate limited', { path, backoffSeconds: Math.round(wait / 1000) });
    throw new UspsError('USPS rate limit reached', { status: 429, code: 'rate_limited', retryable: true });
  }

  let data;
  let buffer = null;
  if (raw && res.ok) {
    buffer = Buffer.from(await res.arrayBuffer());
  } else {
    data = await parse(res);
  }
  if (res.status >= 500) {
    failures += 1;
    if (failures >= BREAKER_THRESHOLD) breakerOpenUntil = Date.now() + BREAKER_OPEN_MS;
    if (attempt < 1 && !noRetry) {
      await sleep(300);
      return request(method, path, opts, attempt + 1, refreshed);
    }
    throw errorFrom(res.status, data);
  }
  failures = 0;
  if (!res.ok) throw errorFrom(res.status, data);
  return raw ? { status: res.status, contentType: res.headers.get('content-type') || '', buffer } : data;
}

const get = (path, query) => request('GET', path, { query });
const post = (path, body, opts = {}) => request('POST', path, { body, ...opts });
const del = (path, opts = {}) => request('DELETE', path, opts);

const _setFetch = (fn) => {
  fetchImpl = fn;
};
const _reset = () => {
  token = null;
  tokenPromise = null;
  failures = 0;
  breakerOpenUntil = 0;
  cooldownUntil = 0;
  fetchImpl = (...args) => fetch(...args);
};

module.exports = { UspsError, isConfigured, isProduction, baseUrl, getToken, get, post, del, request, _setFetch, _reset };
