'use strict';
const Coupon = require('@models/Coupon');

const claimCoupon = (couponId, userId) => {
  const conditions = [
    { $or: [{ usageLimit: { $lte: 0 } }, { usageLimit: { $exists: false } }, { $expr: { $lt: ['$usageCount', '$usageLimit'] } }] },
  ];
  if (userId) {
    conditions.push({
      $expr: {
        $lt: [
          { $size: { $filter: { input: { $ifNull: ['$usedBy', []] }, cond: { $eq: ['$$this.user', userId] } } } },
          { $ifNull: ['$perUserLimit', 1] },
        ],
      },
    });
  }
  return Coupon.findOneAndUpdate(
    { _id: couponId, status: 'active', $and: conditions },
    { $inc: { usageCount: 1 }, ...(userId ? { $push: { usedBy: { user: userId } } } : {}) },
    { new: true },
  );
};

const releaseCoupon = async (couponId, userId) => {
  if (!couponId) return;
  const coupon = await Coupon.findById(couponId).select('usedBy usageCount').lean();
  if (!coupon) return;
  const usedBy = [...(coupon.usedBy || [])];
  if (userId) {
    const index = usedBy.findIndex((u) => String(u.user) === String(userId));
    if (index > -1) usedBy.splice(index, 1);
  }
  await Coupon.updateOne({ _id: couponId, usageCount: { $gt: 0 } }, { $inc: { usageCount: -1 }, $set: { usedBy } });
};

module.exports = { claimCoupon, releaseCoupon };
