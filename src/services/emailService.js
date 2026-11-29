const nodemailer = require('nodemailer');
const templates = require('@services/emailTemplates');

const SMTP_HOST = 'smtp.gmail.com';
const SMTP_PORT = 587;
const FROM_NAME = 'JR Security Cameras';

let transporter;
const getTransporter = () => {
  if (transporter !== undefined) return transporter;
  const { SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_USER || !SMTP_PASS) return (transporter = null);
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: false,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  return transporter;
};

const fromEmail = () => process.env.SMTP_USER;

const getEmailContext = async () => {
  const { getContact, DEFAULTS } = require('@lib/siteContact');
  let contact = { ...DEFAULTS, returnAddress: DEFAULTS.address };
  try {
    contact = await getContact();
  } catch {
  }
  const storeUrl = String(process.env.STOREFRONT_URL || 'http://localhost:3001').replace(/\/$/, '');
  return {
    contact,
    storeUrl,
    adminUrl: String(process.env.ADMIN_URL || '').replace(/\/$/, ''),
    logoUrl: process.env.EMAIL_LOGO_URL || `${storeUrl}/images/jr-logo.png`,
    year: new Date().getFullYear(),
  };
};

const deliver = async ({ to, cc, bcc, replyTo, rendered, attachments = [], headers }) => {
  if (!rendered) return null;
  const smtp = getTransporter();
  if (!smtp) {
    console.log(`[email disabled] "${rendered.subject}" → ${Array.isArray(to) ? to.join(', ') : to}`);
    return { messageId: 'email-disabled' };
  }
  try {
    return await smtp.sendMail({
      from: { name: FROM_NAME, address: fromEmail() },
      to,
      cc,
      bcc,
      replyTo: replyTo || fromEmail(),
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      attachments,
      headers,
    });
  } catch (err) {
    const detail = err?.message || String(err);
    throw new Error(/sender|signature|from/i.test(detail) ? `Email sender rejected. (${detail})` : `Failed to send email: ${detail}`);
  }
};

const adminRecipients = async () => {
  const extra = String(process.env.ADMIN_NOTIFY_EMAILS || '')
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);
  let admins = [];
  try {
    const User = require('@models/User');
    admins = (await User.find({ role: { $in: ['admin', 'superadmin', 'manager'] } }).select('email').lean()).map((u) => u.email);
  } catch {
  }
  return [...new Set([...admins, ...extra].filter(Boolean).map((e) => e.toLowerCase()))];
};

const customerOf = (order) => ({
  email: String(order?.user?.email || order?.guest?.email || '').trim(),
  name: order?.user?.fullname || order?.address?.fullname || order?.guest?.fullname || '',
});

const sendOtpEmail = async ({ email, name, otp, purpose = 'reset' }) => {
  if (!email || !otp) throw new Error('Email and OTP are required to send verification mail');
  console.log(`[email] ${purpose} OTP for ${email}: ${otp}`);
  const ctx = await getEmailContext();
  const result = await deliver({ to: email, replyTo: undefined, rendered: templates.otp(ctx, { name, otp, purpose }) });
  console.log(`[email] OTP sent → ${email} | OTP: ${otp}`);
  return result;
};

const sendNewsletterConfirmEmail = async ({ email, confirmUrl }) => {
  if (!email || !confirmUrl) throw new Error('Email and confirmation URL are required');
  const ctx = await getEmailContext();
  return deliver({ to: email, rendered: templates.newsletterConfirm(ctx, { confirmUrl }) });
};

const sendFaqAnswerEmail = async ({ name, email, question, answer }) => {
  if (!email || !answer) throw new Error('Customer email and a response message are required');
  const ctx = await getEmailContext();
  const result = await deliver({ to: email, rendered: templates.faqAnswer(ctx, { name, question, answer }) });
  console.log('[email] FAQ response sent →', email);
  return result;
};

const addressList = (value) => {
  const list = String(value || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  return list.length ? list.join(',') : undefined;
};

const sendOrderInvoiceEmail = async ({ order, to, cc, bcc, subject, message, payUrl }) => {
  if (!order) throw new Error('An order is required to send an invoice');
  const recipient = String(to || order.user?.email || order.guest?.email || '').trim();
  if (!recipient) throw new Error('No email address to send the invoice to');

  const ctx = await getEmailContext();
  const rendered = templates.invoice(ctx, { order, name: customerOf(order).name, message, payUrl });
  const custom = String(subject || '').trim();
  const result = await deliver({
    to: recipient,
    cc: addressList(cc),
    bcc: addressList(bcc),
    rendered: custom ? { ...rendered, subject: custom } : rendered,
  });
  console.log('[email] Invoice sent →', recipient);
  return result;
};

const sendShippingUpdateEmail = async ({ order, stage }) => {
  const { email, name } = customerOf(order);
  if (!email || !templates.SHIPPING_COPY[stage]) return null;
  const dedup = require('@lib/emailDedup');
  const key = `shipping:${order._id}:${stage}`;
  if (!(await dedup.claim(key))) return null;
  try {
    const ctx = await getEmailContext();
    return await deliver({ to: email, rendered: templates.shippingUpdate(ctx, { order, name, stage }) });
  } catch (err) {
    await dedup.release(key);
    console.error('[email] Shipping update failed:', err?.message || err);
    return null;
  }
};

const sendReturnLabelEmail = async ({ order, pdf }) => {
  const { email, name } = customerOf(order);
  if (!email) throw new Error('No email address for this customer');
  const number = order.returnShipment?.trackingNumber;
  const ctx = await getEmailContext();
  return deliver({
    to: email,
    rendered: templates.returnLabel(ctx, { order, name }),
    attachments: pdf ? [{ filename: `return-label-${number || order.orderNumber}.pdf`, content: Buffer.from(pdf), contentType: 'application/pdf' }] : [],
  });
};

module.exports = {
  getEmailContext,
  deliver,
  adminRecipients,
  customerOf,
  sendOtpEmail,
  sendNewsletterConfirmEmail,
  sendFaqAnswerEmail,
  sendOrderInvoiceEmail,
  sendShippingUpdateEmail,
  sendReturnLabelEmail,
};
