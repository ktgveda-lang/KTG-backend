'use strict';
const ActivityLog = require('@models/ActivityLog');
const response = require('@responses');

module.exports = {
  getAll: async (req, res) => {
    try {
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
      const { module: mod, action, actorRole, search, from, to } = req.query;

      const filter = {};
      if (mod) filter.module = mod;
      if (action) filter.action = action;
      if (actorRole) filter.actorRole = actorRole;
      if (from || to) {
        filter.createdAt = {};
        if (from) filter.createdAt.$gte = new Date(from);
        if (to) {
          const end = new Date(to);
          end.setHours(23, 59, 59, 999);
          filter.createdAt.$lte = end;
        }
      }
      if (search && String(search).trim()) {
        const rx = new RegExp(
          String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
          'i',
        );
        filter.$or = [
          { actorName: rx },
          { actorEmail: rx },
          { summary: rx },
          { path: rx },
          { module: rx },
        ];
      }

      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const [logs, total, todayCount, moduleAgg] = await Promise.all([
        ActivityLog.find(filter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        ActivityLog.countDocuments(filter),
        ActivityLog.countDocuments({ createdAt: { $gte: startOfDay } }),
        ActivityLog.aggregate([
          { $group: { _id: '$module', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 8 },
        ]),
      ]);

      return response.ok(res, {
        data: logs,
        stats: {
          total,
          todayCount,
          modules: moduleAgg.map((m) => ({ module: m._id, count: m.count })),
        },
        pagination: {
          total,
          totalPages: Math.ceil(total / limit) || 1,
          currentPage: page,
          limit,
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
