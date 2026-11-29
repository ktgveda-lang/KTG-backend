'use strict';
const {
  BRAND,
  NAME,
  esc,
  paragraphs,
  money,
  firstName,
  button,
  p,
  small,
  heading,
  callout,
  details,
  orderSummary,
  make,
} = require('./layout');

const faqAnswer = (ctx, { name, question, answer }) =>
  make(ctx, `Re: your question – ${NAME}`, {
    preheader: 'Our team has replied to your question.',
    eyebrow: 'Customer care',
    title: 'Reply to your question',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, thanks for getting in touch. Here's our response:`) +
      (question
        ? `<div style="background:#f8fafc;border-radius:8px;padding:16px 18px;margin:0 0 16px;"><div style="font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${BRAND.muted};margin-bottom:6px;">Your question</div><div style="font-size:14px;line-height:1.6;color:${BRAND.muted};">${paragraphs(question)}</div></div>`
        : '') +
      callout(`<div style="font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${BRAND.orange};margin-bottom:6px;">Our response</div>${paragraphs(answer)}`, 'brand') +
      small('Still need a hand? Just reply to this email and our team will get back to you.'),
  });

const faqReceived = (ctx, { name, question }) =>
  make(ctx, `We got your question – ${NAME}`, {
    preheader: "Thanks for reaching out — we'll reply soon.",
    eyebrow: 'Customer care',
    title: 'We got your question',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, thanks for reaching out. Our team has your question and will reply by email, usually within 1–2 business days.`) +
      (question ? callout(`<strong>Your question</strong><br/>${paragraphs(question)}`, 'info') : '') +
      button('Visit the shop', `${ctx.storeUrl}/shop`, { color: BRAND.navy }),
  });

const ticketCreated = (ctx, { name, ticket }) =>
  make(ctx, `We received your request ${ticket.ticketNumber || ''} – ${NAME}`, {
    preheader: 'Your support request is with our team.',
    eyebrow: `Ticket ${ticket.ticketNumber || ''}`,
    title: 'We received your request',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, thanks for contacting us. Your request is with our team and we'll reply as soon as we can — usually within 1 business day.`) +
      details([
        ['Ticket', esc(ticket.ticketNumber || '')],
        ['Subject', esc(ticket.subject)],
        ['Category', esc(ticket.category || '')],
        ['Priority', esc(ticket.priority || '')],
      ]) +
      callout(`<strong>You wrote</strong><br/>${paragraphs(String(ticket.description || '').slice(0, 600))}`, 'info') +
      button('View my request', `${ctx.storeUrl}/account`, { color: BRAND.navy }),
  });

const ticketReply = (ctx, { name, ticket, message }) =>
  make(ctx, `New reply on ${ticket.ticketNumber || 'your request'} – ${NAME}`, {
    preheader: 'The JR Security team replied to your request.',
    eyebrow: `Ticket ${ticket.ticketNumber || ''}`,
    title: 'We replied to your request',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, our team replied to <strong>${esc(ticket.subject)}</strong>:`) +
      callout(paragraphs(String(message || '').slice(0, 1500)), 'brand') +
      button('Open conversation', `${ctx.storeUrl}/account`) +
      small('You can answer from your account and the conversation will stay on the same ticket.'),
  });

const ticketStatus = (ctx, { name, ticket }) => {
  const resolved = ticket.status === 'resolved';
  return make(ctx, `Your request ${ticket.ticketNumber || ''} was ${resolved ? 'resolved' : 'closed'} – ${NAME}`, {
    preheader: `We marked your request as ${resolved ? 'resolved' : 'closed'}.`,
    eyebrow: `Ticket ${ticket.ticketNumber || ''}`,
    title: resolved ? 'Your request was resolved' : 'Your request was closed',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, we've marked your request <strong>${esc(ticket.subject)}</strong> as ${resolved ? 'resolved' : 'closed'}.`) +
      (resolved
        ? p('If everything is sorted, there is nothing more to do — we would love to hear how we did, so please rate your experience from your account. If something is still wrong, reply and we will reopen it.')
        : p('If you need anything else, just open a new request any time.')) +
      button('Go to my account', `${ctx.storeUrl}/account`, { color: BRAND.navy }),
  });
};

const walletCredit = (ctx, { name, amount, points, description, balance }) =>
  make(ctx, `Your JR Security wallet was credited`, {
    preheader: 'New credit has been added to your wallet.',
    eyebrow: 'Wallet',
    title: 'Credit added to your wallet',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, great news — your wallet has been topped up.`) +
      details([
        ['Credit added', Number(amount) ? esc(money(amount)) : ''],
        ['Reward points', Number(points) ? esc(`${points} pts`) : ''],
        ['Reason', description ? esc(description) : ''],
        ['New balance', balance !== undefined ? esc(money(balance)) : ''],
      ]) +
      button('Use it on your next order', `${ctx.storeUrl}/shop`),
  });

const adminAlert = (ctx, { subject, eyebrow = 'Admin alert', title, intro, rows = [], tone = 'brand', note, cta, order }) =>
  make(ctx, `[JR Security] ${subject}`, {
    preheader: intro || title,
    eyebrow,
    title,
    audience: 'admin',
    body:
      (intro ? p(intro) : '') +
      (note ? callout(note, tone) : '') +
      details(rows) +
      (order ? heading('Order summary') + orderSummary(order) : '') +
      (cta ? button(cta.label, cta.url, { color: BRAND.navy }) : ''),
  });

module.exports = {
  faqAnswer,
  faqReceived,
  ticketCreated,
  ticketReply,
  ticketStatus,
  walletCredit,
  adminAlert,
};
