'use strict';
const {
  BRAND,
  NAME,
  esc,
  paragraphs,
  money,
  orderMoney,
  dateText,
  firstName,
  orderRef,
  PAYMENT_LABELS,
  button,
  p,
  small,
  callout,
  details,
  addressBlock,
  tracker,
  orderSummary,
  make,
  accountOrdersUrl,
  uspsTrackUrl,
} = require('./layout');

const orderConfirmation = (ctx, { order, name, payUrl }) => {
  const cod = order.paymentMethod === 'COD';
  const unpaid = !cod && order.paymentStatus !== 'paid';
  return make(ctx, `Order confirmed ${orderRef(order)} – ${NAME}`, {
    preheader: `Thanks ${firstName(name)} — we've received your order ${orderRef(order)}.`,
    eyebrow: `Order ${orderRef(order)}`,
    title: 'Thank you for your order!',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, we've received your order and our team is getting it ready. We'll email you again as soon as it ships.`) +
      tracker('placed') +
      (unpaid
        ? callout(`<strong>Payment pending.</strong> Your order will be processed once payment is received.${payUrl ? ' Use the button below to complete it.' : ''}`, 'brand') + (payUrl ? button('Complete payment', payUrl) : '')
        : cod
          ? callout(`<strong>Cash on delivery.</strong> Please keep ${orderMoney(order, order.totalAmount)} ready when your package arrives.`, 'brand')
          : '') +
      details([
        ['Order number', esc(orderRef(order))],
        ['Order date', esc(dateText(order.createdAt))],
      ]) +
      orderSummary(order) +
      button('View my orders', accountOrdersUrl(ctx), { color: BRAND.navy }) +
      small(`Changed your mind? You can cancel from your account while the order is still being prepared. See our <a href="${esc(ctx.storeUrl)}/refund-policy" style="color:${BRAND.orange};">returns policy</a> for details.`),
  });
};

const paymentReceived = (ctx, { order, name, amount, method }) =>
  make(ctx, `Payment received for order ${orderRef(order)} – ${NAME}`, {
    preheader: `We received ${orderMoney(order, amount ?? order.totalAmount)} — thank you!`,
    eyebrow: `Order ${orderRef(order)}`,
    title: 'Payment received',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, thank you — your payment went through and your order is now being prepared.`) +
      callout(`<strong>${orderMoney(order, amount ?? order.totalAmount)}</strong> paid${method ? ` by ${esc(PAYMENT_LABELS[method] || method)}` : ''} on ${esc(dateText(new Date(), true))}. Keep this email as your receipt.`, 'good') +
      details([
        ['Order number', esc(orderRef(order))],
        ['Amount paid', esc(orderMoney(order, amount ?? order.totalAmount))],
        ['Payment method', esc(PAYMENT_LABELS[method || order.paymentMethod] || '')],
      ]) +
      orderSummary(order) +
      button('View order', accountOrdersUrl(ctx), { color: BRAND.navy }),
  });

const paymentFailed = (ctx, { order, name, reason }) =>
  make(ctx, `Payment problem with order ${orderRef(order)} – ${NAME}`, {
    preheader: "Your payment didn't go through. Your items are still reserved for a short time.",
    eyebrow: `Order ${orderRef(order)}`,
    title: "Your payment didn't go through",
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, we couldn't complete the payment for your order <strong>${esc(orderRef(order))}</strong>. No money was taken.`) +
      (reason ? callout(`Reason from your bank: <em>${esc(reason)}</em>`, 'bad') : '') +
      p('Your items are held for you for a short while. Please try again with another card or payment method.') +
      button('Try payment again', accountOrdersUrl(ctx)) +
      small(`Still stuck? Reply to this email or contact us at ${esc(ctx.contact?.email || '')} and we'll help.`),
  });

const orderProcessing = (ctx, { order, name }) =>
  make(ctx, `We're preparing your order ${orderRef(order)} – ${NAME}`, {
    preheader: 'Your order is being picked and packed.',
    eyebrow: `Order ${orderRef(order)}`,
    title: "We're preparing your order",
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, good news — your order is now being picked and packed at our warehouse.`) +
      tracker('processing') +
      orderSummary(order, { showAddress: true }) +
      button('View order', accountOrdersUrl(ctx), { color: BRAND.navy }),
  });

const SHIPPING_COPY = {
  shipped: { subject: 'is on its way', eyebrow: 'On its way', title: 'Your order has shipped', line: 'Your package has been handed to USPS and is on its way to you.', stage: 'shipped' },
  out_for_delivery: { subject: 'is out for delivery', eyebrow: 'Almost there', title: 'Out for delivery today', line: 'Your package is out for delivery and should arrive today.', stage: 'shipped' },
  delivered: { subject: 'was delivered', eyebrow: 'Delivered', title: 'Your order was delivered', line: 'USPS marked your package as delivered. We hope you love your new gear!', stage: 'delivered' },
};

const shippingUpdate = (ctx, { order, name, stage }) => {
  const copy = SHIPPING_COPY[stage];
  if (!copy) return null;
  const number = order.tracking?.trackingNumber;
  const url = order.tracking?.url || uspsTrackUrl(number);
  const eta = order.tracking?.estimatedDelivery;
  return make(ctx, `Your order ${orderRef(order)} ${copy.subject} – ${NAME}`, {
    preheader: copy.line,
    eyebrow: copy.eyebrow,
    title: copy.title,
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, ${esc(copy.line)}`) +
      tracker(copy.stage) +
      details([
        ['Order number', esc(orderRef(order))],
        ['Carrier', number ? 'USPS' : ''],
        ['Tracking number', number ? esc(number) : ''],
        ['Estimated delivery', stage !== 'delivered' && eta ? esc(eta) : ''],
        ['Delivering to', order.address?.line1 ? addressBlock(order.address).replace(/<br\/>/g, ', ') : ''],
      ]) +
      (url ? button(stage === 'delivered' ? 'View tracking' : 'Track your package', url) : '') +
      (stage === 'delivered'
        ? small(`Something not right? You can request a return from your account within the return window. See our <a href="${esc(ctx.storeUrl)}/refund-policy" style="color:${BRAND.orange};">returns policy</a>.`)
        : ''),
  });
};

const orderCancelled = (ctx, { order, name, refunded, reason }) =>
  make(ctx, `Order ${orderRef(order)} was cancelled – ${NAME}`, {
    preheader: refunded ? 'Your order was cancelled and a refund is on its way.' : 'Your order was cancelled.',
    eyebrow: `Order ${orderRef(order)}`,
    title: 'Your order was cancelled',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, your order <strong>${esc(orderRef(order))}</strong> has been cancelled.`) +
      (reason ? callout(`<strong>Note:</strong> ${paragraphs(reason)}`, 'info') : '') +
      (refunded
        ? callout(`A refund of <strong>${orderMoney(order, order.totalAmount)}</strong> has been issued to your original payment method. Banks usually take 5–10 business days to show it.`, 'good')
        : order.paymentStatus === 'paid'
          ? callout('Your payment will be refunded to your original payment method. We will email you once it has been issued.', 'brand')
          : '') +
      orderSummary(order, { showAddress: false }) +
      button('Continue shopping', `${ctx.storeUrl}/shop`) +
      small(`Questions? Contact us at ${esc(ctx.contact?.email || '')}.`),
  });

const refundIssued = (ctx, { order, name, amount, full }) =>
  make(ctx, `${full ? 'Refund' : 'Partial refund'} issued for order ${orderRef(order)} – ${NAME}`, {
    preheader: `${money(amount, order.currency?.code)} is on its way back to you.`,
    eyebrow: `Order ${orderRef(order)}`,
    title: full ? 'Your refund is on its way' : 'Partial refund issued',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, we've issued a ${full ? 'full' : 'partial'} refund for your order.`) +
      callout(`<strong>${money(amount, order.currency?.code)}</strong> is returning to your original payment method. Banks typically take <strong>5–10 business days</strong> to show it on your statement.`, 'good') +
      details([
        ['Order number', esc(orderRef(order))],
        ['Refund amount', esc(money(amount, order.currency?.code))],
        ['Order total', esc(orderMoney(order, order.totalAmount))],
      ]) +
      button('View order', accountOrdersUrl(ctx), { color: BRAND.navy }) +
      small(`See our <a href="${esc(ctx.storeUrl)}/refund-policy" style="color:${BRAND.orange};">returns & refunds policy</a> for how refunds work.`),
  });

const returnRequested = (ctx, { order, name, reason }) =>
  make(ctx, `We received your return request for ${orderRef(order)} – ${NAME}`, {
    preheader: 'Our team will review your return request shortly.',
    eyebrow: `Order ${orderRef(order)}`,
    title: 'Return request received',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, we've received your return request and our team will review it shortly — usually within 1–2 business days.`) +
      details([
        ['Order number', esc(orderRef(order))],
        ['Requested on', esc(dateText(order.returnRequest?.requestedAt || new Date()))],
        ['Reason', reason ? paragraphs(reason) : ''],
      ]) +
      callout('<strong>What happens next</strong><br/>1. We review your request<br/>2. If approved, we email you a prepaid USPS return label<br/>3. Drop the package off with USPS<br/>4. We inspect the items and issue your refund', 'brand') +
      button('View my orders', accountOrdersUrl(ctx), { color: BRAND.navy }),
  });

const returnApproved = (ctx, { order, name }) =>
  make(ctx, `Your return for ${orderRef(order)} was approved – ${NAME}`, {
    preheader: 'Your return was approved. Your prepaid label is on its way.',
    eyebrow: `Order ${orderRef(order)}`,
    title: 'Your return was approved',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, good news — your return request for order <strong>${esc(orderRef(order))}</strong> was approved.`) +
      callout("We'll email your <strong>prepaid return label</strong> separately. Print it, attach it to the package and drop it off with USPS. Your refund is issued once we've inspected the returned items.", 'good') +
      (ctx.contact?.returnAddress ? details([['Return address', esc(ctx.contact.returnAddress)]]) : '') +
      button('View my orders', accountOrdersUrl(ctx), { color: BRAND.navy }),
  });

const returnRejected = (ctx, { order, name, note }) =>
  make(ctx, `Update on your return request for ${orderRef(order)} – ${NAME}`, {
    preheader: "We couldn't approve this return request.",
    eyebrow: `Order ${orderRef(order)}`,
    title: "We couldn't approve this return",
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, after reviewing your request for order <strong>${esc(orderRef(order))}</strong> we were unable to approve the return.`) +
      (note ? callout(paragraphs(note), 'info') : '') +
      p(`This is usually because the item falls outside our return conditions — you can read them in our <a href="${esc(ctx.storeUrl)}/refund-policy" style="color:${BRAND.orange};">returns & refunds policy</a>. If you think we got this wrong, just reply and we'll take another look.`) +
      button('Contact support', `mailto:${ctx.contact?.email || ''}`, { color: BRAND.navy }),
  });

const returnLabel = (ctx, { order, name }) => {
  const number = order.returnShipment?.trackingNumber;
  const deduct = Number(order.returnShipment?.deductFromRefund) || 0;
  return make(ctx, `Your return label for order ${orderRef(order)} – ${NAME}`, {
    preheader: 'Print the attached label and drop the package off with USPS.',
    eyebrow: `Order ${orderRef(order)}`,
    title: 'Your return label is ready',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, your return for order <strong>${esc(orderRef(order))}</strong> was approved. Your prepaid label is <strong>attached to this email</strong> as a PDF.`) +
      callout('<strong>How to send it back</strong><br/>1. Print the attached label<br/>2. Pack the items securely and attach the label<br/>3. Drop the package off at any USPS location', 'brand') +
      details([
        ['Return tracking', number ? esc(number) : ''],
        ['Return address', ctx.contact?.returnAddress ? esc(ctx.contact.returnAddress) : ''],
        ['Return postage', deduct ? `${esc(money(deduct, order.currency?.code))} (deducted from refund)` : 'Paid by us'],
      ]) +
      (number ? button('Track return package', uspsTrackUrl(number), { color: BRAND.navy }) : '') +
      small('Your refund is issued after we inspect the returned items.'),
  });
};

const returnReceived = (ctx, { order, name }) =>
  make(ctx, `We received your return for ${orderRef(order)} – ${NAME}`, {
    preheader: "Your return arrived at our warehouse. We're inspecting it now.",
    eyebrow: `Order ${orderRef(order)}`,
    title: 'Your return arrived',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, your return for order <strong>${esc(orderRef(order))}</strong> is back at our warehouse. We're inspecting the items now.`) +
      callout('Once the inspection is complete we will issue your refund and email you a confirmation. This usually takes 1–3 business days.', 'good') +
      button('View my orders', accountOrdersUrl(ctx), { color: BRAND.navy }),
  });

const invoice = (ctx, { order, name, message, payUrl }) =>
  make(ctx, `Invoice for order ${orderRef(order)} – ${NAME}`, {
    preheader: `Invoice total ${orderMoney(order, order.totalAmount)}.`,
    eyebrow: `Invoice · ${orderRef(order)}`,
    title: 'Your invoice',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>,`) +
      (message ? p(paragraphs(message)) : p('Here is the invoice for your order. You can review the details below.')) +
      orderSummary(order) +
      (payUrl ? button('Pay this invoice', payUrl) : '') +
      small(`Questions about this invoice? Reply to this email or contact ${esc(ctx.contact?.email || '')}.`),
  });

module.exports = {
  SHIPPING_COPY,
  orderConfirmation,
  paymentReceived,
  paymentFailed,
  orderProcessing,
  shippingUpdate,
  orderCancelled,
  refundIssued,
  returnRequested,
  returnApproved,
  returnRejected,
  returnLabel,
  returnReceived,
  invoice,
};
