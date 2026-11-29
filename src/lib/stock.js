'use strict';
const Product = require('@models/Product');

const hasColor = (v) => Boolean(v?.color);

const filterFor = (variant, quantity) => {
  if (hasColor(variant)) {
    return variant.label
      ? { colors: { $elemMatch: { name: variant.color, sizes: { $elemMatch: { label: variant.label, stock: { $gte: quantity } } } } } }
      : { colors: { $elemMatch: { name: variant.color, stock: { $gte: quantity } } } };
  }
  return {
    variants: {
      $elemMatch: { type: variant.type, options: { $elemMatch: { label: variant.label, stock: { $gte: quantity } } } },
    },
  };
};

const incFor = (variant, delta) => {
  if (hasColor(variant)) {
    return variant.label
      ? [{ 'colors.$[c].sizes.$[o].stock': delta, 'colors.$[c].stock': delta }, [{ 'c.name': variant.color }, { 'o.label': variant.label }]]
      : [{ 'colors.$[c].stock': delta }, [{ 'c.name': variant.color }]];
  }
  return [{ 'variants.$[g].options.$[o].stock': delta }, [{ 'g.type': variant.type }, { 'o.label': variant.label }]];
};

const isVariantLine = (v) => Boolean(v?.label || v?.color);

async function reserveOne(u) {
  if (isVariantLine(u.variant)) {
    const filter = { _id: u.productId, ...(u.continueSelling ? {} : filterFor(u.variant, u.quantity)) };
    const [inc, arrayFilters] = incFor(u.variant, -u.quantity);
    const res = await Product.updateOne(filter, { $inc: inc }, { arrayFilters });
    return res.matchedCount > 0;
  }
  const filter = { _id: u.productId, ...(u.continueSelling ? {} : { stock: { $gte: u.quantity } }) };
  const res = await Product.updateOne(filter, { $inc: { stock: -u.quantity } });
  return res.matchedCount > 0;
}

async function reserveAggregate(u) {
  if (!isVariantLine(u.variant)) return 0;
  const dec = Math.min(u.quantity, Math.max(u.hadStock || 0, 0));
  if (dec > 0) await Product.updateOne({ _id: u.productId }, { $inc: { stock: -dec } });
  return dec;
}

const LOW_STOCK = Number(process.env.LOW_STOCK_THRESHOLD) || 5;

function warnLowStock(productIds) {
  const day = new Date().toISOString().slice(0, 10);
  [...new Set(productIds.map(String))].forEach((id) => {
    require('@lib/notify').later(async () => {
      const p = await Product.findById(id).select('name stock').lean();
      if (!p || typeof p.stock !== 'number' || p.stock > LOW_STOCK) return;
      const out = p.stock <= 0;
      require('@lib/notify').toAdmins({
        title: out ? 'Out of stock' : 'Low stock',
        message: out ? `${p.name} is sold out.` : `${p.name} has only ${p.stock} left.`,
        type: 'system', link: '/inventory', data: { productId: id },
        key: `stock:${id}:${out ? 'out' : 'low'}:${day}`,
      });
    });
  });
}

async function reserveStock(updates) {
  const done = [];
  for (const u of updates) {
    const ok = await reserveOne(u);
    if (!ok) {
      await releaseStock(done);
      return { ok: false, failed: u };
    }
    const aggregate = await reserveAggregate(u);
    done.push({ ...u, aggregate });
  }
  warnLowStock(done.map((d) => d.productId));
  return { ok: true, reserved: done };
}

async function releaseStock(lines) {
  for (const l of lines) {
    const productId = l.productId || l.product;
    const quantity = l.quantity;
    if (isVariantLine(l.variant)) {
      const [inc, arrayFilters] = incFor(l.variant, quantity);
      await Product.updateOne({ _id: productId }, { $inc: inc }, { arrayFilters });
      const aggregate = l.aggregate !== undefined ? l.aggregate : quantity;
      if (aggregate > 0) await Product.updateOne({ _id: productId }, { $inc: { stock: aggregate } });
    } else {
      await Product.updateOne({ _id: productId }, { $inc: { stock: quantity } });
    }
  }
}

module.exports = { reserveStock, releaseStock };
