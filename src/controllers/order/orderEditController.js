'use strict';
const Order = require('@models/Order');
const Product = require('@models/Product');
const response = require('@responses');
const { sendOrderInvoiceEmail } = require('@services/emailService');
const { renderInvoiceHtml } = require('@lib/invoiceRenderer');
const { generateInvoicePdf } = require('@lib/invoicePdfGenerator');
const {
  ADMIN_ROLES,
  round2,
  plain,
  staffName,
  recalculateTotals,
  quantitiesByProduct,
  reconcileStock,
  editSnapshot,
  describeEdits,
  logEvent,
  syncHoldForStatusChange,
  manualPaymentStatusError,
  emailStatusChange,
} = require('./orderHelpers');

module.exports = {
  updateOrder: async (req, res) => {
    try {
      const order = await Order.findById(req.params.id);
      if (!order) return response.notFound(res, { message: 'Order not found' });
      const statusBefore = order.orderStatus;

      const {
        items,
        address,
        billingAddress,
        tags,
        notes,
        couponCode,
        couponDiscount,
        manualDiscount,
        deliveryCharge,
        shippingLabel,
        tax,
        taxRate,
        taxIncluded,
        currency,
        market,
        paymentMethod,
        paymentStatus,
        orderStatus,
        paymentDueLater,
        paymentDueAt,
        tracking,
        note,
      } = req.body;

      const before = editSnapshot(order);

      if (Array.isArray(items)) {
        if (!items.length) {
          return response.badReq(res, { message: 'An order needs at least one line item' });
        }

        const beforeItems = order.items.map((i) => ({ product: i.product, quantity: i.quantity }));
        const next = [];

        for (const item of items) {
          const quantity = Math.max(1, parseInt(item.quantity, 10) || 1);

          if (item.custom || !item.product) {
            if (!String(item.name || '').trim()) {
              return response.badReq(res, { message: 'Custom items need a name' });
            }
            const price = round2(item.price);
            next.push({
              custom: true,
              name: String(item.name).trim(),
              sku: item.sku || undefined,
              image: item.image || undefined,
              price,
              quantity,
              taxable: item.taxable !== false,
              requiresShipping: item.requiresShipping !== false,
              total: round2(price * quantity),
            });
            continue;
          }

          const product = await Product.findById(item.product);
          if (!product) {
            return response.badReq(res, { message: `Product not found: ${item.product}` });
          }

          const price =
            item.price === undefined || item.price === null || item.price === ''
              ? Number(product.finalPrice) || 0
              : round2(item.price);

          next.push({
            product: product._id,
            productSlug: product.slug,
            name: item.name || product.name,
            image: item.image || product.images?.[0] || '',
            sku: item.sku || product.sku,
            price,
            quantity,
            variant: item.variant || {},
            taxable: item.taxable !== false,
            requiresShipping: item.requiresShipping !== false,
            total: round2(price * quantity),
          });
        }

        const held = quantitiesByProduct(beforeItems);
        for (const [productId, quantity] of quantitiesByProduct(next)) {
          const extra = quantity - (held.get(productId) || 0);
          if (extra <= 0) continue;
          const product = await Product.findById(productId).select('name stock');
          if (product && product.stock < extra) {
            return response.badReq(res, { message: `Insufficient stock for: ${product.name}` });
          }
        }

        await reconcileStock(beforeItems, next);
        order.items = next;
      }

      if (address) {
        order.address = { ...plain(order.address), ...address };
      }

      if (billingAddress) {
        order.billingAddress = { ...plain(order.billingAddress), ...billingAddress };
      }

      if (Array.isArray(tags)) {
        order.tags = [...new Set(tags.map((tag) => String(tag).trim()).filter(Boolean))];
      }

      if (notes !== undefined) {
        order.notes = typeof notes === 'string' ? notes.trim() : '';
      }

      if (couponCode !== undefined) order.couponCode = couponCode || undefined;
      if (couponDiscount !== undefined) order.couponDiscount = round2(couponDiscount);

      if (manualDiscount !== undefined) {
        order.manualDiscount = manualDiscount
          ? {
              title: manualDiscount.title || 'Discount',
              type: manualDiscount.type === 'percentage' ? 'percentage' : 'flat',
              value: Number(manualDiscount.value) || 0,
              reason: manualDiscount.reason || undefined,
            }
          : { title: undefined, type: 'flat', value: 0, amount: 0, reason: undefined };
      }

      if (deliveryCharge !== undefined) {
        order.deliveryCharge = round2(deliveryCharge);
      }
      if (shippingLabel !== undefined) order.shippingLabel = shippingLabel || undefined;

      if (tax !== undefined) order.tax = round2(tax);
      if (taxRate !== undefined) order.taxRate = Number(taxRate) || 0;
      if (taxIncluded !== undefined) order.taxIncluded = !!taxIncluded;

      if (currency) {
        order.currency = {
          code: currency.code || order.currency?.code || 'USD',
          displayCode: currency.displayCode || undefined,
          rate: Number(currency.rate) || 1,
        };
      }

      if (market !== undefined) order.market = market || undefined;
      if (paymentMethod) order.paymentMethod = paymentMethod;
      if (paymentDueLater !== undefined) order.paymentDueLater = !!paymentDueLater;
      if (paymentDueAt !== undefined) order.paymentDueAt = paymentDueAt || undefined;

      const paymentStatusError = manualPaymentStatusError(order, paymentStatus);
      if (paymentStatusError) return response.badReq(res, { message: paymentStatusError });
      if (paymentStatus && paymentStatus !== order.paymentStatus) {
        logEvent(order, `Payment marked as ${paymentStatus} by ${staffName(req.user)}`, req.user);
        order.paymentStatus = paymentStatus;
      }

      if (orderStatus && orderStatus !== order.orderStatus) {
        const holdError = await syncHoldForStatusChange(order, orderStatus);
        if (holdError) return response.badReq(res, { message: holdError });
        order.orderStatus = orderStatus;
        order.statusHistory.push({ status: orderStatus, note, updatedBy: req.user._id });
        logEvent(order, `Order marked as ${orderStatus} by ${staffName(req.user)}`, req.user);
        if (orderStatus === 'delivered') order.deliveredAt = new Date();
        if (orderStatus === 'cancelled') order.cancelledAt = new Date();
      }

      if (tracking) {
        const isNew = tracking.trackingNumber !== order.tracking?.trackingNumber;
        order.tracking = {
          trackingNumber: tracking.trackingNumber || undefined,
          partner: tracking.partner || undefined,
          url: tracking.url || undefined,
        };
        if (isNew && tracking.trackingNumber) {
          logEvent(order, `Tracking number ${tracking.trackingNumber} added`, req.user);
        }
      }

      const changes = describeEdits(before, editSnapshot(order));
      recalculateTotals(order);

      if (changes.length) {
        logEvent(order, `${staffName(req.user)} edited the ${changes.join(', ')}`, req.user);
      }
      order.updatedBy = req.user._id;

      await order.save();
      if (order.orderStatus !== statusBefore) emailStatusChange(order, order.orderStatus, note);
      await order.populate('user', 'fullname email phone');

      return response.ok(res, { message: 'Order updated', data: order });
    } catch (error) {
      return response.error(res, error);
    }
  },

  sendInvoice: async (req, res) => {
    try {
      const order = await Order.findById(req.params.id).populate('user', 'fullname email');
      if (!order) return response.notFound(res, { message: 'Order not found' });

      const to = String(req.body.email || order.user?.email || order.guest?.email || '').trim();
      if (!to) return response.badReq(res, { message: 'This order has no email address' });

      await sendOrderInvoiceEmail({
        order,
        to,
        cc: req.body.cc,
        bcc: req.body.bcc,
        subject: req.body.subject,
        message: req.body.message,
        payUrl: req.body.payUrl,
      });

      order.invoiceSentAt = new Date();
      order.invoiceSentTo = to;
      order.invoiceOptions = {
        lockPrices: req.body.lockPrices !== false,
        allowDiscountCodes: req.body.allowDiscountCodes === true,
      };
      logEvent(order, `Invoice sent to ${to} by ${staffName(req.user)}`, req.user);
      await order.save();

      return response.ok(res, { message: `Invoice sent to ${to}`, data: order });
    } catch (error) {
      return response.error(res, error);
    }
  },

  printInvoice: async (req, res) => {
    try {
      const order = await Order.findById(req.params.id)
        .populate('user', 'fullname email phone');
      if (!order) return res.status(404).send('<h1>Order not found</h1>');

      const isAdmin = req.user && ADMIN_ROLES.includes(req.user.role);
      const isOwner = req.user && String(order.user?._id || order.user) === String(req.user._id);
      const hasOrderNumberProof = req.query.orderNumber && String(req.query.orderNumber).trim().toUpperCase() === String(order.orderNumber).trim().toUpperCase();

      if (!isAdmin && !isOwner && !order.isGuest && !hasOrderNumberProof) {
        return res.status(403).send('<h1>Access denied</h1>');
      }

      if (req.query.format === 'pdf' || req.query.download === '1') {
        const orderNum = order.orderNumber || order._id;
        res.set({
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="invoice-${orderNum}.pdf"`,
          'Cache-Control': 'private, no-store',
        });
        return await generateInvoicePdf(order, res);
      }

      const html = renderInvoiceHtml(order);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(html);
    } catch (error) {
      return res.status(500).send(`<h1>Error generating invoice: ${error.message}</h1>`);
    }
  },

  downloadInvoice: async (req, res) => {
    try {
      const order = await Order.findById(req.params.id)
        .populate('user', 'fullname email phone');
      if (!order) return res.status(404).send('<h1>Order not found</h1>');

      const isAdmin = req.user && ADMIN_ROLES.includes(req.user.role);
      const isOwner = req.user && String(order.user?._id || order.user) === String(req.user._id);
      const hasOrderNumberProof = req.query.orderNumber && String(req.query.orderNumber).trim().toUpperCase() === String(order.orderNumber).trim().toUpperCase();

      if (!isAdmin && !isOwner && !order.isGuest && !hasOrderNumberProof) {
        return res.status(403).send('<h1>Access denied</h1>');
      }

      const orderNum = order.orderNumber || order._id;
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="invoice-${orderNum}.pdf"`,
        'Cache-Control': 'private, no-store',
      });
      return await generateInvoicePdf(order, res);
    } catch (error) {
      return res.status(500).send(`<h1>Error downloading PDF invoice: ${error.message}</h1>`);
    }
  },
};
