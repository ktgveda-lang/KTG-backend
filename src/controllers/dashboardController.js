'use strict';
const Order = require('@models/Order');
const Product = require('@models/Product');
const User = require('@models/User');
const FaqQuestion = require('@models/FaqQuestion');
const NewsletterSubscriber = require('@models/NewsletterSubscriber');
const response = require('@responses');

const LOW_STOCK_THRESHOLD = 10;

const MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const CONFIRMED_STATUSES = ['processing', 'shipped', 'out_for_delivery', 'delivered'];

const CONFIRMED_REVENUE_STAGES = [
  { $match: { orderStatus: { $in: CONFIRMED_STATUSES } } },
  {
    $addFields: {
      confirmedOn: {
        $ifNull: [
          {
            $min: {
              $map: {
                input: {
                  $filter: {
                    input: { $ifNull: ['$statusHistory', []] },
                    as: 'entry',
                    cond: { $in: ['$$entry.status', CONFIRMED_STATUSES] },
                  },
                },
                as: 'entry',
                in: '$$entry.timestamp',
              },
            },
          },
          '$updatedAt',
        ],
      },
    },
  },
];

const PLACED_STAGES = [
  { $match: { orderStatus: { $nin: ['cancelled', 'returned'] } } },
  { $addFields: { confirmedOn: '$createdAt' } },
];

const confirmedRevenue = (from, to) => {
  const stages = [...CONFIRMED_REVENUE_STAGES];
  if (from || to) {
    const range = {};
    if (from) range.$gte = from;
    if (to) range.$lte = to;
    stages.push({ $match: { confirmedOn: range } });
  }
  stages.push({ $group: { _id: null, total: { $sum: '$totalAmount' }, orders: { $sum: 1 } } });
  return Order.aggregate(stages);
};

module.exports = {
  getOverview: async (req, res) => {
    try {
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);

      const [
        totalOrders,
        ordersThisMonth,
        ordersLastMonth,
        totalUsers,
        activeUsers,
        suspendedUsers,
        usersThisMonth,
        totalProducts,
        activeProducts,
        revenueAllTime,
        revenueThisMonth,
        revenueLastMonth,
        pendingOrders,
        lowStockCount,
        totalQuestions,
        unreadQuestions,
        pendingQuestions,
        statusCounts,
        subscribersTotal,
        subscribersThisMonth,
        unpaidOnline,
      ] = await Promise.all([
        Order.countDocuments(),
        Order.countDocuments({ createdAt: { $gte: startOfMonth } }),
        Order.countDocuments({ createdAt: { $gte: startOfLastMonth, $lte: endOfLastMonth } }),
        User.countDocuments({ role: 'user' }),
        User.countDocuments({ role: 'user', status: 'active', isBlocked: { $ne: true } }),
        User.countDocuments({ role: 'user', $or: [{ status: 'suspended' }, { isBlocked: true }] }),
        User.countDocuments({ role: 'user', createdAt: { $gte: startOfMonth } }),
        Product.countDocuments(),
        Product.countDocuments({ status: 'active' }),
        confirmedRevenue(),
        confirmedRevenue(startOfMonth),
        confirmedRevenue(startOfLastMonth, endOfLastMonth),
        Order.countDocuments({ orderStatus: { $in: ['placed', 'processing'] } }),
        Product.countDocuments({ stock: { $lte: LOW_STOCK_THRESHOLD } }),
        FaqQuestion.countDocuments(),
        FaqQuestion.countDocuments({ status: 'new' }),
        FaqQuestion.countDocuments({ status: { $in: ['new', 'read'] } }),
        Order.aggregate([{ $group: { _id: '$orderStatus', count: { $sum: 1 } } }]),
        NewsletterSubscriber.countDocuments({ status: 'confirmed' }),
        NewsletterSubscriber.countDocuments({ status: 'confirmed', createdAt: { $gte: startOfMonth } }),
        Order.countDocuments({ paymentStatus: 'pending', orderStatus: 'placed', paymentMethod: { $ne: 'COD' } }),
      ]);
      const ordersByStatus = {};
      statusCounts.forEach((row) => (ordersByStatus[row._id] = row.count));

      const totalRevenue = revenueAllTime[0]?.total || 0;
      const confirmedOrders = revenueAllTime[0]?.orders || 0;
      const thisMonthRevenue = revenueThisMonth[0]?.total || 0;
      const lastMonthRevenue = revenueLastMonth[0]?.total || 0;

      const revenueGrowth =
        lastMonthRevenue > 0
          ? (((thisMonthRevenue - lastMonthRevenue) / lastMonthRevenue) * 100).toFixed(1)
          : null;

      const orderGrowth =
        ordersLastMonth > 0
          ? (((ordersThisMonth - ordersLastMonth) / ordersLastMonth) * 100).toFixed(1)
          : null;

      return response.ok(res, {
        data: {
          orders: {
            total: totalOrders,
            thisMonth: ordersThisMonth,
            growth: orderGrowth,
            pending: pendingOrders,
            byStatus: ordersByStatus,
            awaitingPayment: unpaidOnline,
          },
          revenue: {
            total: totalRevenue,
            confirmedOrders,
            thisMonth: thisMonthRevenue,
            lastMonth: lastMonthRevenue,
            growth: revenueGrowth,
          },
          users: {
            total: totalUsers,
            active: activeUsers,
            suspended: suspendedUsers,
            thisMonth: usersThisMonth,
          },
          products: { total: totalProducts, active: activeProducts, lowStock: lowStockCount },
          questions: { total: totalQuestions, unread: unreadQuestions, pending: pendingQuestions },
          subscribers: { total: subscribersTotal, thisMonth: subscribersThisMonth },
        },
      });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getSalesChart: async (req, res) => {
    try {
      const { period = 'monthly', days = 30, year, basis = 'confirmed' } = req.query;
      const baseStages = basis === 'placed' ? PLACED_STAGES : CONFIRMED_REVENUE_STAGES;
      const now = new Date();
      const selectedYear = parseInt(year) || now.getFullYear();

      let from;
      let to;
      if (period === 'yearly') {
        from = null;
      } else if (period === 'monthly') {
        from = new Date(selectedYear, 0, 1);
        to = new Date(selectedYear, 11, 31, 23, 59, 59, 999);
      } else {
        const daysBack = Math.min(parseInt(days) || 30, 365);
        from = new Date();
        from.setDate(from.getDate() - daysBack);
      }

      let groupId;
      if (period === 'yearly') {
        groupId = { year: { $year: '$confirmedOn' } };
      } else if (period === 'monthly') {
        groupId = { year: { $year: '$confirmedOn' }, month: { $month: '$confirmedOn' } };
      } else if (period === 'weekly') {
        groupId = { year: { $year: '$confirmedOn' }, week: { $week: '$confirmedOn' } };
      } else {
        groupId = {
          year: { $year: '$confirmedOn' },
          month: { $month: '$confirmedOn' },
          day: { $dayOfMonth: '$confirmedOn' },
        };
      }

      const range = {};
      if (from) range.$gte = from;
      if (to) range.$lte = to;

      const chart = await Order.aggregate([
        ...baseStages,
        ...(from || to ? [{ $match: { confirmedOn: range } }] : []),
        { $group: { _id: groupId, revenue: { $sum: '$totalAmount' }, orders: { $sum: 1 } } },
        { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1, '_id.week': 1 } },
      ]);

      const labelled = chart.map((row) => {
        const month = MONTH_LABELS[(row._id.month || 1) - 1];
        let name;
        if (period === 'yearly') name = String(row._id.year);
        else if (period === 'monthly') name = month;
        else if (period === 'weekly') name = `W${row._id.week} ${row._id.year}`;
        else name = `${month} ${row._id.day}`;
        return { ...row, name };
      });

      let data = labelled;
      if (period === 'monthly') {
        data = MONTH_LABELS.map((label, i) => {
          const hit = labelled.find((row) => row._id.month === i + 1);
          return hit || { _id: { year: selectedYear, month: i + 1 }, revenue: 0, orders: 0, name: label };
        });
      } else if (period === 'yearly') {
        const years = labelled.map((row) => row._id.year);
        const firstYear = Math.min(now.getFullYear() - 4, ...years);
        const lastYear = Math.max(now.getFullYear(), ...years);
        data = [];
        for (let y = firstYear; y <= lastYear; y += 1) {
          const hit = labelled.find((row) => row._id.year === y);
          data.push(hit || { _id: { year: y }, revenue: 0, orders: 0, name: String(y) });
        }
      }

      if (period === 'daily') {
        const daysBack = Math.min(parseInt(days) || 30, 365);
        data = [];
        for (let i = daysBack - 1; i >= 0; i -= 1) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          const hit = labelled.find(
            (row) =>
              row._id.year === d.getFullYear() &&
              row._id.month === d.getMonth() + 1 &&
              row._id.day === d.getDate(),
          );
          data.push(hit || { revenue: 0, orders: 0, name: `${MONTH_LABELS[d.getMonth()]} ${d.getDate()}` });
        }
      }

      return response.ok(res, { data });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getTopProducts: async (req, res) => {
    try {
      const { limit = 10 } = req.query;

      const topProducts = await Order.aggregate([
        { $match: { orderStatus: { $nin: ['cancelled', 'returned'] } } },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$items.product',
            totalSold: { $sum: '$items.quantity' },
            totalRevenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } },
          },
        },
        { $sort: { totalSold: -1 } },
        { $limit: parseInt(limit) },
        {
          $lookup: {
            from: 'products',
            localField: '_id',
            foreignField: '_id',
            as: 'product',
          },
        },
        { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            totalSold: 1,
            totalRevenue: 1,
            'product._id': 1,
            'product.name': 1,
            'product.images': { $slice: ['$product.images', 1] },
            'product.finalPrice': 1,
            'product.stock': 1,
          },
        },
      ]);

      return response.ok(res, { data: topProducts });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getRecentOrders: async (req, res) => {
    try {
      const { limit = 10 } = req.query;

      const orders = await Order.find()
        .select('orderNumber orderStatus paymentStatus totalAmount createdAt items user')
        .populate('user', 'fullname email')
        .sort('-createdAt')
        .limit(parseInt(limit));

      return response.ok(res, { data: orders });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getLowStock: async (req, res) => {
    try {
      const { threshold = LOW_STOCK_THRESHOLD, limit = 20 } = req.query;

      const products = await Product.find({
        stock: { $lte: parseInt(threshold) },
        status: 'active',
      })
        .select('name stock sku images finalPrice category')
        .populate('category', 'name')
        .sort('stock')
        .limit(parseInt(limit));

      return response.ok(res, { data: products });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
