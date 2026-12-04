'use strict';
const Cart = require('@models/Cart');
const Product = require('@models/Product');
const response = require('@responses');

async function buildPopulatedCart(userId) {
  let cart = await Cart.findOne({ user: userId }).populate(
    'items.product',
    'name slug images price finalPrice compareAtPrice stock status continueSellingWhenOutOfStock',
  );

  if (!cart) {
    cart = await Cart.create({ user: userId, items: [], subtotal: 0 });
  }

  let subtotal = 0;
  const validItems = [];
  for (const item of cart.items) {
    const prod = item.product;
    if (!prod || prod.status !== 'active') continue;
    const unitPrice =
      typeof prod.finalPrice === 'number' && prod.finalPrice > 0 ? prod.finalPrice : prod.price;
    const itemTotal = Math.round(unitPrice * item.quantity * 100) / 100;
    subtotal += itemTotal;
    validItems.push({
      _id: item._id,
      product: prod,
      quantity: item.quantity,
      price: unitPrice,
      total: itemTotal,
    });
  }

  cart.subtotal = Math.round(subtotal * 100) / 100;
  return { _id: cart._id, items: validItems, subtotal: cart.subtotal };
}

module.exports = {
  getCart: async (req, res) => {
    try {
      const data = await buildPopulatedCart(req.user._id);
      return response.ok(res, { data });
    } catch (error) {
      return response.error(res, error);
    }
  },

  addItem: async (req, res) => {
    try {
      const { productId, quantity = 1 } = req.body;
      const qty = Math.max(1, parseInt(quantity, 10) || 1);
      if (!productId) return response.badReq(res, { message: 'Product ID is required' });

      const product = await Product.findOne({ _id: productId, status: 'active' });
      if (!product) {
        return response.notFound(res, { message: 'Product is not available' });
      }

      const maxStock = product.continueSellingWhenOutOfStock
        ? 99
        : Math.max(0, Number(product.stock) || 0);

      if (maxStock <= 0) {
        return response.badReq(res, { message: 'This product is currently out of stock' });
      }

      let cart = await Cart.findOne({ user: req.user._id });
      if (!cart) {
        cart = new Cart({ user: req.user._id, items: [] });
      }

      const unitPrice =
        typeof product.finalPrice === 'number' && product.finalPrice > 0
          ? product.finalPrice
          : product.price;

      const existingIdx = cart.items.findIndex(
        (item) => String(item.product) === String(product._id),
      );

      if (existingIdx >= 0) {
        const nextQty = cart.items[existingIdx].quantity + qty;
        if (nextQty > maxStock) {
          return response.badReq(res, {
            message: `Only ${maxStock} unit(s) available in stock`,
          });
        }
        cart.items[existingIdx].quantity = nextQty;
        cart.items[existingIdx].price = unitPrice;
        cart.items[existingIdx].total = Math.round(unitPrice * nextQty * 100) / 100;
      } else {
        if (qty > maxStock) {
          return response.badReq(res, {
            message: `Only ${maxStock} unit(s) available in stock`,
          });
        }
        cart.items.push({
          product: product._id,
          quantity: qty,
          price: unitPrice,
          total: Math.round(unitPrice * qty * 100) / 100,
        });
      }

      await cart.save();
      const data = await buildPopulatedCart(req.user._id);
      return response.ok(res, { message: 'Added to cart', data });
    } catch (error) {
      return response.error(res, error);
    }
  },

  updateItem: async (req, res) => {
    try {
      const { productId } = req.params;
      const qty = parseInt(req.body?.quantity, 10);

      const cart = await Cart.findOne({ user: req.user._id });
      if (!cart) return response.notFound(res, { message: 'Cart not found' });

      const idx = cart.items.findIndex((item) => String(item.product) === String(productId));
      if (idx < 0) return response.notFound(res, { message: 'Item not found in cart' });

      if (!Number.isFinite(qty) || qty <= 0) {
        cart.items.splice(idx, 1);
      } else {
        const product = await Product.findOne({ _id: productId, status: 'active' });
        if (!product) {
          cart.items.splice(idx, 1);
          await cart.save();
          return response.badReq(res, { message: 'Product is no longer available' });
        }
        const maxStock = product.continueSellingWhenOutOfStock
          ? 99
          : Math.max(0, Number(product.stock) || 0);
        if (qty > maxStock) {
          return response.badReq(res, {
            message: `Only ${maxStock} unit(s) available in stock`,
          });
        }
        const unitPrice =
          typeof product.finalPrice === 'number' && product.finalPrice > 0
            ? product.finalPrice
            : product.price;
        cart.items[idx].quantity = qty;
        cart.items[idx].price = unitPrice;
        cart.items[idx].total = Math.round(unitPrice * qty * 100) / 100;
      }

      await cart.save();
      const data = await buildPopulatedCart(req.user._id);
      return response.ok(res, { data });
    } catch (error) {
      return response.error(res, error);
    }
  },

  removeItem: async (req, res) => {
    try {
      const { productId } = req.params;
      await Cart.updateOne(
        { user: req.user._id },
        { $pull: { items: { product: productId } } },
      );
      const data = await buildPopulatedCart(req.user._id);
      return response.ok(res, { data });
    } catch (error) {
      return response.error(res, error);
    }
  },

  clearCart: async (req, res) => {
    try {
      await Cart.updateOne(
        { user: req.user._id },
        { $set: { items: [], coupon: null, couponCode: null, couponDiscount: 0, subtotal: 0 } },
      );
      return response.ok(res, { data: { items: [], subtotal: 0 } });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
