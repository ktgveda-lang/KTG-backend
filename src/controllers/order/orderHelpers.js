'use strict';
const mongoose = require('mongoose');
const Product = require('@models/Product');
const { resolveVariant } = require('@lib/variants');
const { claimCoupon, releaseCoupon } = require('@lib/coupons');
const customerMail = require('@lib/customerMail');
const { reserveStock, releaseStock } = require('@lib/stock');

const CANCELLABLE = ['placed', 'processing'];
const ADMIN_ROLES = ['admin', 'superadmin', 'manager'];

const MAX_LINE_QTY = Number(process.env.MAX_LINE_QTY) || 10;

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

async function priceItems(rawItems) {
  const items = [];
  const stockUpdates = [];
  const couponLines = [];
  const parcelLines = [];
  let subtotal = 0;

  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') return { error: 'Invalid item in order' };
    const quantity = Math.max(parseInt(raw.quantity, 10) || 0, 0);
    if (!mongoose.isValidObjectId(raw.product) || quantity < 1) {
      return { error: 'Invalid item in order' };
    }
    if (quantity > MAX_LINE_QTY) {
      return { error: `You can order up to ${MAX_LINE_QTY} of the same item at once` };
    }
    const product = await Product.findById(raw.product);
    if (!product) return { error: `Product not found: ${raw.product}` };
    if (product.status !== 'active') return { error: `${product.name} is no longer available` };

    const resolved = resolveVariant(product, raw.variant);
    if (resolved.error) return { error: `${product.name}: ${resolved.error}` };
    const unitPrice = resolved.unitPrice;
    const available = resolved.stock;
    const variant = resolved.variant;

    if (!product.continueSellingWhenOutOfStock && available < quantity) {
      return { error: `Insufficient stock for: ${product.name}` };
    }

    const total = round2(unitPrice * quantity);
    subtotal += total;
    items.push({
      product: product._id,
      productSlug: product.slug,
      name: product.name,
      image: resolved.image || product.images?.[0] || '',
      sku: product.sku,
      price: unitPrice,
      quantity,
      variant,
      total,
    });
    parcelLines.push({ quantity, weight: product.weight, weightUnit: product.weightUnit, dimensions: product.dimensions, package: product.package });
    couponLines.push({
      product: product._id,
      total,
      collections: [product.collection, ...(product.collections || [])].filter(Boolean),
    });
    stockUpdates.push({
      productId: product._id,
      quantity,
      variant,
      hadStock: product.stock,
      continueSelling: product.continueSellingWhenOutOfStock === true,
    });
  }

  return { items, subtotal: round2(subtotal), stockUpdates, couponLines, parcelLines };
}

const plain = (value) =>
  value && typeof value.toObject === 'function' ? value.toObject() : value || {};

const staffName = (user) => user?.fullname || user?.email || 'Staff';

const manualDiscountAmount = (discount, base) => {
  const value = Number(discount?.value) || 0;
  if (value <= 0 || base <= 0) return 0;
  const amount = discount.type === 'percentage' ? (base * value) / 100 : value;
  return round2(Math.min(Math.max(amount, 0), base));
};

const recalculateTotals = (order) => {
  const subtotal = round2(
    (order.items || []).reduce((sum, item) => sum + (Number(item.total) || 0), 0),
  );
  order.subtotal = subtotal;

  const couponDiscount = round2(Math.min(Number(order.couponDiscount) || 0, subtotal));
  order.couponDiscount = couponDiscount;

  const manualAmount = manualDiscountAmount(order.manualDiscount, subtotal - couponDiscount);
  if (order.manualDiscount) order.manualDiscount.amount = manualAmount;

  const discounted = Math.max(0, subtotal - couponDiscount - manualAmount);

  const rate = Number(order.taxRate) || 0;
  if (rate > 0) {
    order.tax = order.taxIncluded
      ? round2(discounted - discounted / (1 + rate / 100))
      : round2((discounted * rate) / 100);
  }

  const taxToAdd = order.taxIncluded ? 0 : Number(order.tax) || 0;
  order.totalAmount = round2(discounted + (Number(order.deliveryCharge) || 0) + taxToAdd);
  return order;
};

const quantitiesByProduct = (items = []) => {
  const map = new Map();
  for (const item of items) {
    const ref = item.product?._id || item.product;
    if (!ref) continue;
    const id = String(ref);
    map.set(id, (map.get(id) || 0) + (Number(item.quantity) || 0));
  }
  return map;
};

const reconcileStock = async (before, after) => {
  const held = quantitiesByProduct(before);
  const wanted = quantitiesByProduct(after);
  const ids = new Set([...held.keys(), ...wanted.keys()]);
  await Promise.all(
    [...ids].map((id) => {
      const delta = (held.get(id) || 0) - (wanted.get(id) || 0);
      return delta ? Product.findByIdAndUpdate(id, { $inc: { stock: delta } }) : null;
    }),
  );
};

const stableJson = (value) =>
  JSON.stringify(value, (key, val) =>
    val && typeof val === 'object' && !Array.isArray(val)
      ? Object.keys(val)
          .sort()
          .reduce((acc, k) => {
            acc[k] = val[k];
            return acc;
          }, {})
      : val,
  );

const editSnapshot = (order) => ({
  items: JSON.stringify(
    (order.items || []).map((item) => [
      String(item.product || ''),
      item.name,
      item.price,
      item.quantity,
    ]),
  ),
  address: stableJson(plain(order.address)),
  billingAddress: stableJson(plain(order.billingAddress)),
  tags: JSON.stringify(order.tags || []),
  discount: JSON.stringify([
    order.manualDiscount?.type,
    order.manualDiscount?.value,
    order.manualDiscount?.title,
    order.couponCode,
    order.couponDiscount,
  ]),
  shipping: JSON.stringify([order.deliveryCharge, order.shippingLabel]),
  tax: JSON.stringify([order.tax, order.taxRate, order.taxIncluded]),
  currency: JSON.stringify([
    order.currency?.code,
    order.currency?.displayCode,
    order.currency?.rate,
    order.market,
  ]),
  notes: order.notes || '',
  paymentMethod: order.paymentMethod,
  paymentDueLater: !!order.paymentDueLater,
});

const EDIT_LABELS = {
  items: 'line items',
  address: 'shipping address',
  billingAddress: 'billing address',
  tags: 'tags',
  discount: 'discount',
  shipping: 'shipping',
  tax: 'tax',
  currency: 'currency and market',
  notes: 'notes',
  paymentMethod: 'payment method',
  paymentDueLater: 'payment terms',
};

const describeEdits = (before, after) =>
  Object.keys(EDIT_LABELS)
    .filter((key) => before[key] !== after[key])
    .map((key) => EDIT_LABELS[key]);

const logEvent = (order, message, user) => {
  order.timeline.push({
    kind: 'event',
    message,
    author: user?._id,
    authorName: staffName(user),
  });
};

const releaseOrderHold = async (order) => {
  await releaseStock(order.items);
  if (order.coupon) await releaseCoupon(order.coupon, order.user);
};

const syncHoldForStatusChange = async (order, nextStatus) => {
  const was = order.orderStatus;
  if (!nextStatus || nextStatus === was) return null;
  if (nextStatus === 'cancelled') {
    await releaseOrderHold(order);
    return null;
  }
  if (was === 'cancelled') {
    const updates = order.items
      .filter((i) => i.product)
      .map((i) => ({ productId: i.product, quantity: i.quantity, variant: i.variant?.label || i.variant?.color ? { type: i.variant.type, label: i.variant.label, color: i.variant.color } : {}, hadStock: i.quantity, continueSelling: false }));
    const reserved = await reserveStock(updates);
    if (!reserved.ok) return 'Some items are out of stock now, so this cancelled order cannot be reopened';
    if (order.coupon) await claimCoupon(order.coupon, order.user);
  }
  return null;
};

const manualPaymentStatusError = (order, requested) => {
  if (!requested || requested === order.paymentStatus) return null;
  if (order.paymentStatus === 'paid') {
    return 'This order is already paid — its payment status can no longer be changed manually. Use a refund instead.';
  }
  if (requested === 'paid') {
    return 'An order can only be marked paid by the payment process, not manually.';
  }
  return null;
};

const emailStatusChange = (order, status, note) => {
  if (status === 'processing') customerMail.orderProcessing(order._id);
  else if (status === 'cancelled') customerMail.orderCancelled(order._id, { refunded: order.paymentStatus === 'refunded', reason: note });
  else if (['shipped', 'out_for_delivery', 'delivered'].includes(status)) customerMail.shippingUpdate(order._id, status);
};

module.exports = {
  CANCELLABLE,
  ADMIN_ROLES,
  round2,
  priceItems,
  plain,
  staffName,
  recalculateTotals,
  quantitiesByProduct,
  reconcileStock,
  editSnapshot,
  describeEdits,
  logEvent,
  releaseOrderHold,
  syncHoldForStatusChange,
  manualPaymentStatusError,
  emailStatusChange,
};
