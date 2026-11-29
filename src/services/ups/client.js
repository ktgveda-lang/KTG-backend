'use strict';
const crypto = require('crypto');
const endpoints = require('./endpoints');
const log = require('@utils/paymentLog');

const TIMEOUT_MS = 10000;
const TOKEN_MARGIN_MS = 60 * 1000;
const BREAKER_THRESHOLD = 5;
const BREAKER_OPEN_MS = 60 * 1000;
const DEFAULT_COOLDOWN_MS = 60 * 1000;

class UpsError extends Error {
  constructor(message, { status = 0, code = 'ups_error', retryable = false, details } = {}) {
    super(message);
    this.name = 'UpsError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.details = details;
  }
}

const isProduction = () => String(process.env.UPS_ENV || '').toLowerCase() === 'production';
const baseUrl = () =>
  (process.env.UPS_BASE_URL || (isProduction() ? 'https://onlinetools.ups.com/api' : 'https://wwwcie.ups.com/api')).replace(/\/$/, '');

const isConfigured = () => Boolean(process.env.UPS_CLIENT_ID && process.env.UPS_CLIENT_SECRET && process.env.UPS_ACCOUNT_NUMBER);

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
    throw new UpsError(error.name === 'AbortError' ? 'UPS did not answer in time' : 'Could not reach UPS', {
      code: error.name === 'AbortError' ? 'timeout' : 'network',
      retryable: true,
    });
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
  const errors = body?.response?.errors || body?.errors || [];
  const primary = Array.isArray(errors) && errors.length > 0 ? errors[0] : (body?.error || body || {});
  const message =
    primary.message ||
    primary.error_description ||
    primary.description ||
    body?.message ||
    `UPS answered ${status}`;
  const code = String(primary.code || primary.error || `http_${status}`);
  return new UpsError(String(message).slice(0, 300), {
    status,
    code,
    retryable: status >= 500,
    details: body,
  });
};

async function fetchToken() {
  if (!process.env.UPS_CLIENT_ID || !process.env.UPS_CLIENT_SECRET) {
    throw new UpsError('UPS is not configured (UPS_CLIENT_ID / UPS_CLIENT_SECRET are missing)', { code: 'not_configured' });
  }

  const creds = Buffer.from(`${process.env.UPS_CLIENT_ID}:${process.env.UPS_CLIENT_SECRET}`).toString('base64');
  const body = new URLSearchParams({ grant_type: 'client_credentials' }).toString();

  const res = await timedFetch(`${baseUrl()}${endpoints.token}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      Authorization: `Basic ${creds}`,
    },
    body,
  });

  const data = await parse(res);
  if (!res.ok || !data?.access_token) {
    const error = errorFrom(res.status, data);
    throw new UpsError(`UPS refused the credentials: ${error.message}`, {
      status: res.status,
      code: 'auth_failed',
      retryable: res.status >= 500,
      details: data,
    });
  }

  const seconds = Number(data.expires_in) || 3600;
  token = { value: data.access_token, expiresAt: Date.now() + seconds * 1000 };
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
  if (Date.now() < breakerOpenUntil) throw new UpsError('UPS is temporarily unavailable', { code: 'circuit_open', retryable: true });
  if (Date.now() < cooldownUntil) throw new UpsError('UPS rate limit reached, backing off', { status: 429, code: 'rate_limited', retryable: true });

  const bearer = await getToken();
  let res;
  try {
    res = await timedFetch(`${baseUrl()}${withQuery(path, query)}`, {
      method,
      headers: {
        Authorization: `Bearer ${bearer}`,
        Accept: 'application/json',
        transId: crypto.randomUUID(),
        transactionSrc: 'jr-security',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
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
    log.warn('ups rate limited', { path, backoffSeconds: Math.round(wait / 1000) });
    throw new UpsError('UPS rate limit reached', { status: 429, code: 'rate_limited', retryable: true });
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

module.exports = {
  UpsError,
  isConfigured,
  isProduction,
  baseUrl,
  getToken,
  get,
  post,
  del,
  request,
  _setFetch,
  _reset,
};

