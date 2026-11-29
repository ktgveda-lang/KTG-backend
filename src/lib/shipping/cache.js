'use strict';
const ShippingCache = require('@models/ShippingCache');

const get = async (key) => {
  const doc = await ShippingCache.findOne({ key, expiresAt: { $gt: new Date() } }).lean();
  return doc ? doc.value : undefined;
};

const set = async (key, value, ttlSeconds) => {
  await ShippingCache.updateOne({ key }, { $set: { value, expiresAt: new Date(Date.now() + ttlSeconds * 1000) } }, { upsert: true });
};

const inflight = new Map();
async function remember(key, ttlSeconds, fn) {
  try {
    const hit = await get(key);
    if (hit !== undefined) return hit;
  } catch (_) {
  }
  if (inflight.has(key)) return inflight.get(key);
  const promise = (async () => {
    const value = await fn();
    try {
      await set(key, value, ttlSeconds);
    } catch (_) {
    }
    return value;
  })().finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

module.exports = { get, set, remember };
