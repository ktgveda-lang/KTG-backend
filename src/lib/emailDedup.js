'use strict';
const mongoose = require('mongoose');

const DAY = 24 * 60 * 60;
const ready = () => mongoose.connection.readyState === 1;

async function claim(key, ttlSeconds = 365 * DAY) {
  if (!key || !ready()) return true;
  const EmailLog = require('@models/EmailLog');
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
  try {
    await EmailLog.create({ key, expiresAt });
    return true;
  } catch (error) {
    if (error?.code !== 11000) return true;
    const reclaimed = await EmailLog.findOneAndUpdate({ key, expiresAt: { $lte: new Date() } }, { $set: { expiresAt } });
    return Boolean(reclaimed);
  }
}

async function release(key) {
  if (!key || !ready()) return;
  try {
    await require('@models/EmailLog').deleteOne({ key });
  } catch {
  }
}

module.exports = { claim, release, DAY };
