'use strict';

const WebhookEvent = require('@models/WebhookEvent');

const LOCK_MS = 2 * 60 * 1000;

const CLAIMED = 'claimed';
const DUPLICATE = 'duplicate';
const BUSY = 'busy';

const claimEvent = async (eventId, type) => {
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + LOCK_MS);

  try {
    await WebhookEvent.create({ eventId, type, status: 'processing', attempts: 1, lockedUntil });
    return CLAIMED;
  } catch (error) {
    if (error.code !== 11000) throw error;
  }

  const reclaimed = await WebhookEvent.findOneAndUpdate(
    {
      eventId,
      $or: [{ status: 'failed' }, { status: 'processing', lockedUntil: { $lt: now } }],
    },
    { $set: { status: 'processing', lockedUntil }, $inc: { attempts: 1 } },
    { new: true },
  );
  if (reclaimed) return CLAIMED;

  const existing = await WebhookEvent.findOne({ eventId });
  return existing?.status === 'processing' ? BUSY : DUPLICATE;
};

const completeEvent = (eventId, outcome) =>
  WebhookEvent.updateOne(
    { eventId },
    { $set: { status: 'processed', outcome, processedAt: new Date(), error: undefined }, $unset: { lockedUntil: '' } },
  );

const failEvent = (eventId, error) =>
  WebhookEvent.updateOne(
    { eventId },
    { $set: { status: 'failed', error: String(error?.message || error).slice(0, 300) }, $unset: { lockedUntil: '' } },
  );

const cleanupOldWebhookLogs = async (daysOld = 30) => {
  const cutoff = new Date(Date.now() - daysOld * 24 * 60 * 60 * 1000);
  await WebhookEvent.deleteMany({ createdAt: { $lt: cutoff }, status: { $ne: 'failed' } });
};

module.exports = { CLAIMED, DUPLICATE, BUSY, claimEvent, completeEvent, failEvent, cleanupOldWebhookLogs };
