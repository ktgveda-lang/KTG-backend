'use strict';

const BRAND = {
  navy: '#09131e',
  surface: '#121f2e',
  orange: '#FBB701',
  orangeSoft: '#fdf1e7',
  page: '#eef1f5',
  text: '#1f2937',
  muted: '#6b7280',
  line: '#e5e7eb',
  good: '#15803d',
  goodSoft: '#ecfdf3',
  bad: '#b91c1c',
  badSoft: '#fef2f2',
  info: '#1d4ed8',
  infoSoft: '#eff6ff',
};
const FONT = "-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
const NAME = 'JR Security Cameras';

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const paragraphs = (v) => esc(v).replace(/\r?\n/g, '<br/>');

const money = (value, code = 'USD') => {
  const amount = Number(value) || 0;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: code || 'USD' }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
};
const orderMoney = (order, value) => money(value, order?.currency?.code || 'USD');
const dateText = (d, withTime = false) => {
  if (!d) return '';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
};

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'there';
const orderRef = (order) => order?.orderNumber || String(order?._id || '').slice(-6);

const PAYMENT_LABELS = {
  COD: 'Cash on delivery',
  UPI: 'UPI',
  card: 'Card',
  netbanking: 'Net banking',
  wallet: 'Wallet',
  stripe: 'Card (Stripe)',
  afterpay: 'Afterpay',
};

const button = (label, url, { color = BRAND.orange, text = '#ffffff' } = {}) =>
  url
    ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:26px 0 6px;"><tr>
  <td bgcolor="${color}" style="border-radius:8px;"><a href="${esc(url)}" style="display:inline-block;padding:14px 30px;font-family:${FONT};font-size:14px;font-weight:700;letter-spacing:.02em;color:${text};text-decoration:none;">${esc(label)}</a></td>
</tr></table>`
    : '';

const p = (html, extra = '') => `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:${BRAND.text};${extra}">${html}</p>`;
const small = (html) => `<p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:${BRAND.muted};">${html}</p>`;
const heading = (text) =>
  `<p style="margin:26px 0 10px;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${BRAND.orange};">${esc(text)}</p>`;

const callout = (html, tone = 'info') => {
  const t = { info: [BRAND.infoSoft, BRAND.info], good: [BRAND.goodSoft, BRAND.good], bad: [BRAND.badSoft, BRAND.bad], brand: [BRAND.orangeSoft, BRAND.orange] }[tone] || [BRAND.infoSoft, BRAND.info];
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;"><tr>
  <td style="background:${t[0]};border-left:4px solid ${t[1]};border-radius:6px;padding:14px 18px;font-family:${FONT};font-size:14px;line-height:1.6;color:${BRAND.text};">${html}</td>
</tr></table>`;
};

const details = (rows) => {
  const body = rows
    .filter((r) => r && r[1] !== undefined && r[1] !== null && r[1] !== '')
    .map(
      ([label, value], i, all) =>
        `<tr><td style="padding:10px 0;${i < all.length - 1 ? `border-bottom:1px solid ${BRAND.line};` : ''}font-family:${FONT};font-size:13px;color:${BRAND.muted};width:38%;vertical-align:top;">${esc(label)}</td>
<td style="padding:10px 0;${i < all.length - 1 ? `border-bottom:1px solid ${BRAND.line};` : ''}font-family:${FONT};font-size:14px;font-weight:600;color:${BRAND.text};text-align:right;vertical-align:top;">${value}</td></tr>`,
    )
    .join('');
  return body
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px;background:#f8fafc;border:1px solid ${BRAND.line};border-radius:10px;"><tr><td style="padding:6px 18px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${body}</table></td></tr></table>`
    : '';
};

const addressBlock = (a = {}) => {
  const lines = [a.fullname, a.line1, a.line2, [a.city, [a.state, a.pincode].filter(Boolean).join(' ')].filter(Boolean).join(', '), a.country, a.phone].filter(Boolean);
  return lines.map(esc).join('<br/>');
};

const tracker = (stage) => {
  const steps = [
    ['placed', 'Placed'],
    ['processing', 'Processing'],
    ['shipped', 'Shipped'],
    ['delivered', 'Delivered'],
  ];
  const at = { placed: 0, processing: 1, shipped: 2, out_for_delivery: 2, delivered: 3 }[stage] ?? 0;
  const cells = steps
    .map(([, label], i) => {
      const done = i <= at;
      return `<td align="center" style="width:25%;font-family:${FONT};">
  <div style="height:6px;background:${done ? BRAND.orange : BRAND.line};${i === 0 ? 'border-radius:6px 0 0 6px;' : ''}${i === 3 ? 'border-radius:0 6px 6px 0;' : ''}"></div>
  <div style="padding-top:8px;font-size:11px;font-weight:${i === at ? '700' : '500'};letter-spacing:.04em;color:${done ? BRAND.text : '#9ca3af'};">${label}</div>
</td>`;
    })
    .join('');
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:6px 0 24px;"><tr>${cells}</tr></table>`;
};

const isHttps = (u) => /^https:\/\//i.test(String(u || ''));

const orderSummary = (order, { showAddress = true } = {}) => {
  const items = (order.items || [])
    .map((it) => {
      const variant = [it.variant?.label, it.variant?.color].filter(Boolean).join(' · ');
      const thumb = isHttps(it.image)
        ? `<img src="${esc(it.image)}" width="56" height="56" alt="" style="display:block;width:56px;height:56px;object-fit:cover;border-radius:8px;border:1px solid ${BRAND.line};"/>`
        : `<div style="width:56px;height:56px;border-radius:8px;background:${BRAND.page};"></div>`;
      return `<tr>
<td style="padding:12px 0;border-bottom:1px solid ${BRAND.line};width:68px;vertical-align:top;">${thumb}</td>
<td style="padding:12px 8px;border-bottom:1px solid ${BRAND.line};font-family:${FONT};vertical-align:top;">
  <div style="font-size:14px;font-weight:600;color:${BRAND.text};">${esc(it.name)}</div>
  ${variant ? `<div style="font-size:12px;color:${BRAND.muted};margin-top:2px;">${esc(variant)}</div>` : ''}
  <div style="font-size:12px;color:${BRAND.muted};margin-top:2px;">Qty ${esc(it.quantity)} × ${orderMoney(order, it.price)}</div>
</td>
<td style="padding:12px 0;border-bottom:1px solid ${BRAND.line};font-family:${FONT};font-size:14px;font-weight:600;color:${BRAND.text};text-align:right;vertical-align:top;white-space:nowrap;">${orderMoney(order, it.total)}</td>
</tr>`;
    })
    .join('');

  const discount = (Number(order.couponDiscount) || 0) + (Number(order.manualDiscount?.amount) || 0);
  const row = (label, value, strong) => `<tr>
<td style="padding:5px 0;font-family:${FONT};font-size:${strong ? 16 : 14}px;color:${strong ? BRAND.text : BRAND.muted};font-weight:${strong ? 700 : 400};">${esc(label)}</td>
<td style="padding:5px 0;font-family:${FONT};font-size:${strong ? 16 : 14}px;color:${BRAND.text};font-weight:${strong ? 700 : 500};text-align:right;white-space:nowrap;">${value}</td></tr>`;
  const totals = [
    row('Subtotal', orderMoney(order, order.subtotal)),
    discount > 0 ? row(order.couponCode ? `Discount (${order.couponCode})` : 'Discount', `−${orderMoney(order, discount)}`) : '',
    row(order.shippingLabel ? `Shipping · ${order.shippingLabel}` : 'Shipping', Number(order.deliveryCharge) > 0 ? orderMoney(order, order.deliveryCharge) : 'Free'),
    Number(order.tax) > 0 ? row(order.taxIncluded ? 'Tax (included)' : 'Tax', orderMoney(order, order.tax)) : '',
    `<tr><td colspan="2" style="padding:6px 0 0;"><div style="border-top:2px solid ${BRAND.navy};"></div></td></tr>`,
    row('Total', orderMoney(order, order.totalAmount), true),
  ].join('');

  const address =
    showAddress && order.address?.line1
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:22px 0 0;"><tr>
<td valign="top" width="50%" style="padding-right:10px;font-family:${FONT};font-size:13px;line-height:1.6;color:${BRAND.text};">
  <div style="font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${BRAND.muted};margin-bottom:6px;">Ship to</div>${addressBlock(order.address)}</td>
<td valign="top" width="50%" style="padding-left:10px;font-family:${FONT};font-size:13px;line-height:1.6;color:${BRAND.text};">
  <div style="font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${BRAND.muted};margin-bottom:6px;">Payment</div>${esc(PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod || '—')}<br/><span style="color:${BRAND.muted};">${esc(({ paid: 'Paid', pending: 'Payment pending', failed: 'Payment failed', refunded: 'Refunded', disputed: 'Under review' })[order.paymentStatus] || '')}</span></td>
</tr></table>`
      : '';

  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${items}</table>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:12px;">${totals}</table>${address}`;
};

const POLICY_LINKS = [
  ['Returns & refunds', '/refund-policy'],
  ['Shipping', '/shipping-policy'],
  ['Privacy', '/privacy-policy'],
  ['Terms', '/terms-of-service'],
];

const layout = (ctx, { preheader = '', eyebrow = '', title, body, audience = 'customer', signoff = true, footerNote }) => {
  const store = ctx.storeUrl;
  const logo = isHttps(ctx.logoUrl)
    ? `<img src="${esc(ctx.logoUrl)}" height="38" alt="${NAME}" style="display:block;height:38px;border:0;"/>`
    : `<div style="font-family:${FONT};font-size:20px;font-weight:800;letter-spacing:.2em;color:#ffffff;">JR SECURITY</div>
       <div style="font-family:${FONT};font-size:10px;font-weight:700;letter-spacing:.32em;color:${BRAND.orange};margin-top:3px;">CAMERAS</div>`;

  const links = POLICY_LINKS.map(([label, path]) => `<a href="${esc(store + path)}" style="color:${BRAND.muted};text-decoration:underline;">${label}</a>`).join('&nbsp;&nbsp;·&nbsp;&nbsp;');
  const c = ctx.contact || {};

  const customerFooter = `
${signoff ? `<tr><td style="padding:0 40px 30px;font-family:${FONT};font-size:15px;line-height:1.6;color:${BRAND.text};">
  With gratitude,<br/><strong style="color:${BRAND.navy};">The JR Security Team</strong><br/>
  <span style="font-size:13px;color:${BRAND.muted};">${NAME}</span>
</td></tr>` : ''}
<tr><td style="background:#f8fafc;border-top:1px solid ${BRAND.line};padding:26px 40px;font-family:${FONT};font-size:12px;line-height:1.7;color:${BRAND.muted};text-align:center;">
  <div style="font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${BRAND.navy};margin-bottom:8px;">Need a hand?</div>
  ${c.email ? `<a href="mailto:${esc(c.email)}" style="color:${BRAND.orange};text-decoration:none;font-weight:600;">${esc(c.email)}</a>` : ''}${c.email && c.phone ? '&nbsp;&nbsp;·&nbsp;&nbsp;' : ''}${c.phone ? `<a href="tel:${esc(String(c.phone).replace(/[^+\d]/g, ''))}" style="color:${BRAND.orange};text-decoration:none;font-weight:600;">${esc(c.phone)}</a>` : ''}
  ${c.address ? `<br/>${esc(c.address)}` : ''}
  <div style="margin:14px 0 0;">${links}</div>
  <div style="margin:14px 0 0;color:#9ca3af;">&copy; ${ctx.year} ${NAME}. All rights reserved.<br/>${footerNote || `You are receiving this email because of activity on your ${NAME} account or order.`}</div>
</td></tr>`;

  const adminFooter = `<tr><td style="background:#f8fafc;border-top:1px solid ${BRAND.line};padding:20px 40px;font-family:${FONT};font-size:12px;line-height:1.7;color:${BRAND.muted};text-align:center;">
  Internal alert for the ${NAME} team${ctx.adminUrl ? ` · <a href="${esc(ctx.adminUrl)}" style="color:${BRAND.orange};text-decoration:none;font-weight:600;">Open admin panel</a>` : ''}<br/>
  <span style="color:#9ca3af;">&copy; ${ctx.year} ${NAME}</span>
</td></tr>`;

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="color-scheme" content="light"/><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${BRAND.page};"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 2px 12px rgba(9,19,30,.08);">
  <tr><td style="background:${BRAND.navy};border-top:4px solid ${BRAND.orange};padding:26px 40px;">
    <a href="${esc(store)}" style="text-decoration:none;">${logo}</a>
  </td></tr>
  <tr><td style="background:${BRAND.surface};padding:30px 40px 28px;">
    ${eyebrow ? `<div style="font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:${BRAND.orange};margin-bottom:10px;">${esc(eyebrow)}</div>` : ''}
    <h1 style="margin:0;font-family:${FONT};font-size:26px;line-height:1.25;font-weight:700;color:#ffffff;">${esc(title)}</h1>
  </td></tr>
  <tr><td style="padding:34px 40px 22px;font-family:${FONT};">${body}</td></tr>
  ${audience === 'admin' ? adminFooter : customerFooter}
</table>
</td></tr></table></body></html>`;
};

const htmlToText = (html) =>
  String(html)
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<div style="display:none[\s\S]*?<\/div>/i, '')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href, label) => {
      const text = label.replace(/<[^>]+>/g, '').trim();
      return !text || text === href || href.startsWith('mailto:') || href.startsWith('tel:') ? text || href : `${text} (${href})`;
    })
    .replace(/<\/(tr|p|h1|h2|div|table)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/td>/gi, '  ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const make = (ctx, subject, opts) => {
  const html = layout(ctx, opts);
  return { subject, html, text: htmlToText(html) };
};

const accountOrdersUrl = (ctx) => `${ctx.storeUrl}/account/orders`;
const uspsTrackUrl = (n) => (n ? `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(n)}` : '');

module.exports = {
  BRAND,
  FONT,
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
  heading,
  callout,
  details,
  addressBlock,
  tracker,
  orderSummary,
  htmlToText,
  make,
  accountOrdersUrl,
  uspsTrackUrl,
};
