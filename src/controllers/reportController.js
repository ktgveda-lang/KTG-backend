'use strict';
const Order = require('@models/Order');
const Product = require('@models/Product');
const User = require('@models/User');
const Payment = require('@models/Payment');
const response = require('@responses');

const toCSV = (rows, headers) => {
  const escape = (val) => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    return str.includes(',') || str.includes('"') || str.includes('\n')
      ? `"${str.replace(/"/g, '""')}"`
      : str;
  };
  const header = headers.map((h) => escape(h.label)).join(',');
  const body = rows.map((row) => headers.map((h) => escape(row[h.key])).join(',')).join('\n');
  return `${header}\n${body}`;
};

const sendCSV = (res, filename, csv) => {
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
};

const parseDateRange = (from, to) => {
  const filter = {};
  if (from) filter.$gte = new Date(from);
  if (to) {
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    filter.$lte = end;
  }
  return Object.keys(filter).length ? filter : null;
};

module.exports = {
  ordersReport: async (req, res) => {
    try {
      const { from, to, status } = req.query;
      const filter = {};
      const dateRange = parseDateRange(from, to);
      if (dateRange) filter.createdAt = dateRange;
      if (status) filter.status = status;

      const orders = await Order.find(filter)
        .select('orderNumber status totalAmount paymentMethod createdAt user items')
        .populate('user', 'fullname email phone')
        .sort('-createdAt')
        .lean();

      const headers = [
        { key: 'orderNumber', label: 'Order Number' },
        { key: 'customerName', label: 'Customer Name' },
        { key: 'customerEmail', label: 'Email' },
        { key: 'customerPhone', label: 'Phone' },
        { key: 'status', label: 'Status' },
        { key: 'totalAmount', label: 'Total Amount (₹)' },
        { key: 'paymentMethod', label: 'Payment Method' },
        { key: 'itemCount', label: 'Items' },
        { key: 'createdAt', label: 'Order Date' },
      ];

      const rows = orders.map((o) => ({
        orderNumber: o.orderNumber,
        customerName: o.user?.fullname || '',
        customerEmail: o.user?.email || '',
        customerPhone: o.user?.phone || '',
        status: o.status,
        totalAmount: o.totalAmount,
        paymentMethod: o.paymentMethod,
        itemCount: o.items?.length || 0,
        createdAt: new Date(o.createdAt).toLocaleString('en-IN'),
      }));

      const csv = toCSV(rows, headers);
      sendCSV(res, `orders-report-${Date.now()}.csv`, csv);
    } catch (error) {
      return response.error(res, error);
    }
  },

  revenueReport: async (req, res) => {
    try {
      const { from, to, period = 'daily' } = req.query;
      const matchFilter = { status: 'success' };
      const dateRange = parseDateRange(from, to);
      if (dateRange) matchFilter.createdAt = dateRange;

      let groupId;
      if (period === 'monthly') {
        groupId = { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } };
      } else if (period === 'weekly') {
        groupId = { year: { $year: '$createdAt' }, week: { $week: '$createdAt' } };
      } else {
        groupId = {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' },
          day: { $dayOfMonth: '$createdAt' },
        };
      }

      const data = await Payment.aggregate([
        { $match: matchFilter },
        {
          $group: {
            _id: groupId,
            revenue: { $sum: '$amount' },
            transactions: { $sum: 1 },
          },
        },
        { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1, '_id.week': 1 } },
      ]);

      const headers = [
        { key: 'period', label: 'Period' },
        { key: 'revenue', label: 'Revenue (₹)' },
        { key: 'transactions', label: 'Transactions' },
      ];

      const rows = data.map((d) => {
        let periodLabel = '';
        if (period === 'monthly') periodLabel = `${d._id.year}-${String(d._id.month).padStart(2, '0')}`;
        else if (period === 'weekly') periodLabel = `${d._id.year}-W${d._id.week}`;
        else periodLabel = `${d._id.year}-${String(d._id.month).padStart(2, '0')}-${String(d._id.day).padStart(2, '0')}`;
        return { period: periodLabel, revenue: d.revenue.toFixed(2), transactions: d.transactions };
      });

      const csv = toCSV(rows, headers);
      sendCSV(res, `revenue-report-${Date.now()}.csv`, csv);
    } catch (error) {
      return response.error(res, error);
    }
  },

  productsReport: async (req, res) => {
    try {
      const { from, to } = req.query;
      const matchFilter = { orderStatus: { $nin: ['cancelled'] } };
      const dateRange = parseDateRange(from, to);
      if (dateRange) matchFilter.createdAt = dateRange;

      const salesData = await Order.aggregate([
        { $match: matchFilter },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$items.product',
            totalSold: { $sum: '$items.quantity' },
            totalRevenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } },
          },
        },
        {
          $lookup: {
            from: 'products',
            localField: '_id',
            foreignField: '_id',
            as: 'product',
          },
        },
        { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
        { $sort: { totalSold: -1 } },
      ]);

      const headers = [
        { key: 'name', label: 'Product Name' },
        { key: 'sku', label: 'SKU' },
        { key: 'stock', label: 'Current Stock' },
        { key: 'finalPrice', label: 'Price (₹)' },
        { key: 'totalSold', label: 'Units Sold' },
        { key: 'totalRevenue', label: 'Revenue (₹)' },
        { key: 'avgRating', label: 'Avg Rating' },
        { key: 'status', label: 'Status' },
      ];

      const rows = salesData.map((d) => ({
        name: d.product?.name || 'Deleted Product',
        sku: d.product?.sku || '',
        stock: d.product?.stock ?? '',
        finalPrice: d.product?.finalPrice ?? '',
        totalSold: d.totalSold,
        totalRevenue: d.totalRevenue.toFixed(2),
        avgRating: d.product?.avgRating ?? '',
        status: d.product?.status || '',
      }));

      const csv = toCSV(rows, headers);
      sendCSV(res, `products-report-${Date.now()}.csv`, csv);
    } catch (error) {
      return response.error(res, error);
    }
  },

  usersReport: async (req, res) => {
    try {
      const { from, to } = req.query;
      const filter = { role: 'user' };
      const dateRange = parseDateRange(from, to);
      if (dateRange) filter.createdAt = dateRange;

      const users = await User.find(filter)
        .select('fullname email phone isVerified createdAt lastLogin')
        .sort('-createdAt')
        .lean();

      const headers = [
        { key: 'fullname', label: 'Full Name' },
        { key: 'email', label: 'Email' },
        { key: 'phone', label: 'Phone' },
        { key: 'isVerified', label: 'Verified' },
        { key: 'createdAt', label: 'Joined Date' },
        { key: 'lastLogin', label: 'Last Login' },
      ];

      const rows = users.map((u) => ({
        fullname: u.fullname,
        email: u.email,
        phone: u.phone || '',
        isVerified: u.isVerified ? 'Yes' : 'No',
        createdAt: new Date(u.createdAt).toLocaleDateString('en-IN'),
        lastLogin: u.lastLogin ? new Date(u.lastLogin).toLocaleDateString('en-IN') : '',
      }));

      const csv = toCSV(rows, headers);
      sendCSV(res, `users-report-${Date.now()}.csv`, csv);
    } catch (error) {
      return response.error(res, error);
    }
  },

  inventoryReport: async (req, res) => {
    try {
      const { status, lowStock } = req.query;
      const filter = {};
      if (status) filter.status = status;
      if (lowStock === 'true') filter.stock = { $lte: 10 };

      const products = await Product.find(filter)
        .select('name sku stock finalPrice status category avgRating totalReviews')
        .populate('category', 'name')
        .sort('stock')
        .lean();

      const headers = [
        { key: 'name', label: 'Product Name' },
        { key: 'sku', label: 'SKU' },
        { key: 'category', label: 'Category' },
        { key: 'stock', label: 'Stock' },
        { key: 'finalPrice', label: 'Price (₹)' },
        { key: 'inventoryValue', label: 'Inventory Value (₹)' },
        { key: 'status', label: 'Status' },
        { key: 'avgRating', label: 'Rating' },
        { key: 'totalReviews', label: 'Reviews' },
      ];

      const rows = products.map((p) => ({
        name: p.name,
        sku: p.sku || '',
        category: p.category?.name || '',
        stock: p.stock,
        finalPrice: p.finalPrice,
        inventoryValue: (p.stock * p.finalPrice).toFixed(2),
        status: p.status,
        avgRating: p.avgRating || 0,
        totalReviews: p.totalReviews || 0,
      }));

      const csv = toCSV(rows, headers);
      sendCSV(res, `inventory-report-${Date.now()}.csv`, csv);
    } catch (error) {
      return response.error(res, error);
    }
  },
};
