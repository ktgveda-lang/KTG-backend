'use strict';
const log = require('@utils/paymentLog');

const dedup = require('./emailDedup');

const run = (label, job, key, ttlSeconds) => {
  Promise.resolve()
    .then(async () => {
      if (key && !(await dedup.claim(key, ttlSeconds))) return;
      try {
        await job();
      } catch (error) {
        if (key) await dedup.release(key);
        throw error;
      }
    })
    .catch((error) => log.warn(`email failed: ${label}`, { error: error?.message || String(error) }));
};

const idOf = (v) => String(v?._id || v || '');

const svc = () => require('@services/emailService');
const tpl = () => require('@services/emailTemplates');

const loadOrder = async (orderOrId) => {
  const Order = require('@models/Order');
  const id = orderOrId?._id || orderOrId;
  return Order.findById(id).populate('user', 'fullname email').lean();
};

const toCustomer = async (label, rendererName, data, to) => {
  if (!to) return;
  const ctx = await svc().getEmailContext();
  const rendered = tpl()[rendererName](ctx, data);
  if (rendered) await svc().deliver({ to, rendered });
};

const forOrder = (label, rendererName, orderOrId, extra = {}, key, ttlSeconds) =>
  run(label, async () => {
    const order = await loadOrder(orderOrId);
    if (!order) return;
    const { email, name } = svc().customerOf(order);
    await toCustomer(label, rendererName, { order, name, ...extra }, email);
  }, key, ttlSeconds);

const toAdmins = (label, key, build, ttlSeconds) =>
  run(`admin:${label}`, async () => {
    const recipients = await svc().adminRecipients();
    if (!recipients.length) return;
    const ctx = await svc().getEmailContext();
    const t = tpl();
    const link = (path, text) => (ctx.adminUrl ? { label: text, url: `${ctx.adminUrl}${path}` } : undefined);
    const options = await build(ctx, { link, esc: t.esc, money: t.money });
    if (!options) return;
    await svc().deliver({ to: recipients, replyTo: undefined, rendered: t.adminAlert(ctx, options) });
  }, key, ttlSeconds);

const ref = (order) => order?.orderNumber || String(order?._id || '').slice(-6);
const orderRows = (order, customer) => [
  ['Order', tpl().esc(ref(order))],
  ['Customer', tpl().esc(customer?.fullname || order?.guest?.fullname || order?.address?.fullname || 'Guest')],
  ['Email', tpl().esc(customer?.email || order?.guest?.email || '')],
  ['Total', tpl().esc(tpl().money(order?.totalAmount, order?.currency?.code))],
];

module.exports = {
  welcome: (user) => run('welcome', () => toCustomer('welcome', 'welcome', { name: user.fullname }, user.email), `welcome:${idOf(user)}`),
  passwordChanged: (user) => run('password changed', () => toCustomer('password changed', 'passwordChanged', { name: user.fullname }, user.email)),
  newsletterWelcome: (email) => run('newsletter welcome', () => toCustomer('newsletter welcome', 'newsletterWelcome', {}, email), `nl-welcome:${email}`, 300),
  newsletterUnsubscribed: (email) => run('newsletter unsubscribed', () => toCustomer('newsletter unsubscribed', 'newsletterUnsubscribed', {}, email), `nl-unsub:${email}`, 300),
  orderPlaced: (orderOrId) => forOrder('order confirmation', 'orderConfirmation', orderOrId, {}, `order-placed:${idOf(orderOrId)}`),
  orderProcessing: (orderOrId) => forOrder('order processing', 'orderProcessing', orderOrId, {}, `order-processing:${idOf(orderOrId)}`),
  shippingUpdate: (orderOrId, stage) => forOrder('shipping update', 'shippingUpdate', orderOrId, { stage }, `shipping:${idOf(orderOrId)}:${stage}`),
  orderCancelled: (orderOrId, extra = {}) => {
    const id = idOf(orderOrId);
    const job = () => forOrder('order cancelled', 'orderCancelled', orderOrId, extra, `order-cancelled:${id}`);
    if (!extra.refunded) return job();
    return run('order cancelled', async () => {
      const order = await loadOrder(orderOrId);
      if (order) await dedup.claim(`refund:${id}:${Math.round((Number(order.totalAmount) || 0) * 100)}`);
      job();
    });
  },
  paymentReceived: (orderOrId, extra = {}) => forOrder('payment received', 'paymentReceived', orderOrId, extra, `payment-received:${idOf(orderOrId)}:${extra.paymentId || ''}`),
  paymentFailed: (orderOrId, extra = {}) => forOrder('payment failed', 'paymentFailed', orderOrId, extra, `payment-failed:${idOf(orderOrId)}:${extra.paymentId || ''}`),
  refundIssued: (orderOrId, extra = {}) => forOrder('refund', 'refundIssued', orderOrId, extra, `refund:${idOf(orderOrId)}:${Math.round((Number(extra.amount) || 0) * 100)}`),
  returnRequested: (orderOrId, extra) => forOrder('return requested', 'returnRequested', orderOrId, extra, `return-requested:${idOf(orderOrId)}`),
  returnApproved: (orderOrId) => forOrder('return approved', 'returnApproved', orderOrId, {}, `return-approved:${idOf(orderOrId)}`),
  returnRejected: (orderOrId, extra) => forOrder('return rejected', 'returnRejected', orderOrId, extra, `return-rejected:${idOf(orderOrId)}`),
  returnReceived: (orderOrId) => forOrder('return received', 'returnReceived', orderOrId, {}, `return-received:${idOf(orderOrId)}`),

  faqReceived: ({ name, email, question }) => run('faq received', () => toCustomer('faq received', 'faqReceived', { name, question }, email), `faq-received:${email}:${String(question).slice(0, 80)}`, 600),

  ticketCreated: (ticket, user) => run('ticket created', () => toCustomer('ticket created', 'ticketCreated', { name: user?.fullname, ticket }, user?.email), `ticket-created:${idOf(ticket)}`),
  ticketReply: (ticketOrId, message, messageId) =>
    run('ticket reply', async () => {
      const SupportTicket = require('@models/SupportTicket');
      const ticket = await SupportTicket.findById(ticketOrId?._id || ticketOrId).populate('user', 'fullname email').lean();
      if (!ticket?.user?.email) return;
      await toCustomer('ticket reply', 'ticketReply', { name: ticket.user.fullname, ticket, message }, ticket.user.email);
    }, `ticket-reply:${idOf(ticketOrId)}:${messageId || ''}`),
  ticketStatus: (ticketOrId, status) =>
    run('ticket status', async () => {
      const SupportTicket = require('@models/SupportTicket');
      const ticket = await SupportTicket.findById(ticketOrId?._id || ticketOrId).populate('user', 'fullname email').lean();
      if (!ticket?.user?.email || !['resolved', 'closed'].includes(ticket.status)) return;
      await toCustomer('ticket status', 'ticketStatus', { name: ticket.user.fullname, ticket }, ticket.user.email);
    }, `ticket-status:${idOf(ticketOrId)}:${status}`, 600),

  walletCredit: (userId, extra) =>
    run('wallet credit', async () => {
      const User = require('@models/User');
      const user = await User.findById(userId).select('fullname email').lean();
      if (user?.email) await toCustomer('wallet credit', 'walletCredit', { name: user.fullname, ...extra }, user.email);
    }),

  adminNewOrder: (orderOrId) =>
    toAdmins('new order', `admin-new-order:${idOf(orderOrId)}`, async (ctx, { link }) => {
      const order = await loadOrder(orderOrId);
      if (!order) return null;
      return {
        subject: `New order ${ref(order)} · ${tpl().money(order.totalAmount, order.currency?.code)}`,
        eyebrow: 'New order',
        title: `New order ${ref(order)}`,
        intro: 'A customer just placed an order. Review it and start fulfilment.',
        tone: 'good',
        rows: [...orderRows(order, order.user), ['Payment', tpl().esc(`${order.paymentMethod} · ${order.paymentStatus}`)]],
        order,
        cta: link(`/orders/${order._id}`, 'Open order'),
      };
    }),
  adminPaymentFailed: (orderOrId, reason, paymentId) =>
    toAdmins('payment failed', `admin-payment-failed:${idOf(orderOrId)}:${paymentId || ''}`, async (ctx, { link }) => {
      const order = await loadOrder(orderOrId);
      if (!order) return null;
      return { subject: `Payment failed · ${ref(order)}`, eyebrow: 'Payment', title: `Payment failed for ${ref(order)}`, tone: 'bad', note: reason ? `Reason: ${tpl().esc(reason)}` : undefined, rows: orderRows(order, order.user), cta: link(`/orders/${order._id}`, 'Open order') };
    }),
  adminPaymentReview: (orderOrId, reason) =>
    toAdmins('payment review', `admin-payment-review:${idOf(orderOrId)}`, async (ctx, { link }) => {
      const order = await loadOrder(orderOrId);
      if (!order) return null;
      return { subject: `Payment needs review · ${ref(order)}`, eyebrow: 'Payment', title: 'Payment needs your review', tone: 'bad', note: `Money arrived but ${tpl().esc(reason)}. Check it in Stripe before shipping.`, rows: orderRows(order, order.user), cta: link(`/orders/${order._id}`, 'Open order') };
    }),
  adminRefund: (orderOrId, amount, full) =>
    toAdmins('refund', `admin-refund:${idOf(orderOrId)}:${Math.round((Number(amount) || 0) * 100)}`, async (ctx, { link }) => {
      const order = await loadOrder(orderOrId);
      if (!order) return null;
      return { subject: `Refund processed · ${ref(order)}`, eyebrow: 'Payment', title: full ? 'Full refund processed' : 'Partial refund processed', tone: 'info', rows: [...orderRows(order, order.user), ['Refunded', tpl().esc(tpl().money(amount, order.currency?.code))]], cta: link(`/orders/${order._id}`, 'Open order') };
    }),
  adminDispute: (orderId, reason) =>
    toAdmins('dispute', `admin-dispute:${idOf(orderId)}:${reason || ''}`, async (ctx, { link }) => {
      const order = await loadOrder(orderId);
      return { subject: `Payment dispute opened${order ? ` · ${ref(order)}` : ''}`, eyebrow: 'Payment', title: 'A customer opened a payment dispute', tone: 'bad', note: `Reason: ${tpl().esc(reason || 'unknown')}. Respond in Stripe before the deadline to avoid losing the dispute.`, rows: order ? orderRows(order, order.user) : [], cta: order ? link(`/orders/${order._id}`, 'Open order') : undefined };
    }),
  adminReturnRequested: (orderOrId, reason) =>
    toAdmins('return requested', `admin-return-requested:${idOf(orderOrId)}`, async (ctx, { link }) => {
      const order = await loadOrder(orderOrId);
      if (!order) return null;
      return { subject: `Return requested · ${ref(order)}`, eyebrow: 'Return', title: `Return requested for ${ref(order)}`, tone: 'brand', note: `Reason: ${tpl().esc(reason || 'no reason given')}`, rows: orderRows(order, order.user), cta: link(`/orders/${order._id}`, 'Review return') };
    }),
  adminReturnArrived: (orderOrId) =>
    toAdmins('return arrived', `admin-return-arrived:${idOf(orderOrId)}`, async (ctx, { link }) => {
      const order = await loadOrder(orderOrId);
      if (!order) return null;
      return { subject: `Return arrived · ${ref(order)}`, eyebrow: 'Return', title: 'A return package arrived', tone: 'good', note: 'The return is back at the warehouse. Inspect it, then issue the refund.', rows: orderRows(order, order.user), cta: link(`/orders/${order._id}`, 'Open order') };
    }),
  adminDeliveryProblem: (orderOrId, status) =>
    toAdmins('delivery problem', `admin-delivery-problem:${idOf(orderOrId)}:${status || ''}`, async (ctx, { link }) => {
      const order = await loadOrder(orderOrId);
      if (!order) return null;
      return { subject: `Delivery problem · ${ref(order)}`, eyebrow: 'Delivery', title: 'USPS reports a delivery problem', tone: 'bad', note: `Carrier status: ${tpl().esc(status || 'exception')}`, rows: [...orderRows(order, order.user), ['Tracking', tpl().esc(order.tracking?.trackingNumber || '')]], cta: link(`/orders/${order._id}`, 'Open order') };
    }),
  adminOrderCancelled: (orderOrId, { by = 'The customer', reason } = {}) =>
    toAdmins('order cancelled', `admin-order-cancelled:${idOf(orderOrId)}`, async (ctx, { link }) => {
      const order = await loadOrder(orderOrId);
      if (!order) return null;
      return { subject: `Order cancelled · ${ref(order)}`, eyebrow: 'Order', title: `Order ${ref(order)} was cancelled`, tone: 'info', note: `${tpl().esc(by)} cancelled this order.${reason ? ` Reason: ${tpl().esc(reason)}` : ''}`, rows: orderRows(order, order.user), cta: link(`/orders/${order._id}`, 'Open order') };
    }),
  adminNewTicket: (ticket, user) =>
    toAdmins('new ticket', `admin-new-ticket:${idOf(ticket)}`, async (ctx, { link }) => ({
      subject: `New support ticket · ${ticket.ticketNumber || ''}`,
      eyebrow: 'Support',
      title: 'New support ticket',
      tone: 'brand',
      note: tpl().esc(String(ticket.description || '').slice(0, 500)),
      rows: [['Ticket', tpl().esc(ticket.ticketNumber || '')], ['Subject', tpl().esc(ticket.subject)], ['Customer', tpl().esc(`${user?.fullname || ''} ${user?.email ? `<${user.email}>` : ''}`.trim())], ['Category', tpl().esc(ticket.category || '')], ['Priority', tpl().esc(ticket.priority || '')]],
      cta: link('/customer-query', 'Open support inbox'),
    })),
  adminCustomerReply: (ticket, user, message, messageId) =>
    toAdmins('customer reply', `admin-ticket-reply:${idOf(ticket)}:${messageId || ''}`, async (ctx, { link }) => ({
      subject: `Customer replied · ${ticket.ticketNumber || ''}`,
      eyebrow: 'Support',
      title: 'A customer replied',
      tone: 'brand',
      note: tpl().esc(String(message || '').slice(0, 500)),
      rows: [['Ticket', tpl().esc(ticket.ticketNumber || '')], ['Subject', tpl().esc(ticket.subject)], ['Customer', tpl().esc(user?.fullname || '')]],
      cta: link('/customer-query', 'Open support inbox'),
    })),
  adminNewQuestion: ({ name, email, question }) =>
    toAdmins('new question', `admin-new-question:${email}:${String(question).slice(0, 80)}`, async (ctx, { link }) => ({
      subject: `New customer question${name ? ` from ${name}` : ''}`,
      eyebrow: 'Customer care',
      title: 'A visitor asked a question',
      tone: 'brand',
      note: tpl().esc(String(question || '').slice(0, 600)),
      rows: [['Name', tpl().esc(name || '')], ['Email', tpl().esc(email || '')]],
      cta: link('/customer-query', 'Answer in admin'),
    })),
};
