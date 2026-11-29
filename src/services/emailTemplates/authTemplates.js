'use strict';
const {
  BRAND,
  FONT,
  NAME,
  esc,
  paragraphs,
  firstName,
  button,
  p,
  small,
  callout,
  make,
} = require('./layout');

const welcome = (ctx, { name }) =>
  make(ctx, `Welcome aboard, ${firstName(name)} – ${NAME}`, {
    preheader: 'Your JR Security account is ready. Here is what you can do next.',
    eyebrow: 'Welcome to the crew',
    title: `Welcome aboard, ${firstName(name)}!`,
    body:
      p(`Thanks for joining <strong>${NAME}</strong>. Your account is ready — gear up for the water with gear built for the coast.`) +
      callout('<strong>With your account you can</strong><br/>• Check out faster with saved addresses<br/>• Track every order from the warehouse to your door<br/>• Request returns and reach our team in a couple of clicks<br/>• Keep a wishlist and earn reward points', 'brand') +
      button('Start shopping', `${ctx.storeUrl}/shop`) +
      small('If you did not create this account, please contact us right away so we can secure it.'),
  });

const otp = (ctx, { name, otp: code, minutes = 5, purpose = 'reset' }) => {
  const login = purpose === 'login';
  return make(ctx, `${code} is your JR Security ${login ? 'sign-in' : 'verification'} code`, {
    preheader: `Your ${login ? 'sign-in' : 'password reset'} code is ${code}. It expires in ${minutes} minutes.`,
    eyebrow: 'Account security',
    title: login ? 'Confirm your sign-in' : 'Reset your password',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, ${login ? 'enter this code to finish signing in to the JR Security admin panel' : 'use this code to reset your password'}. It expires in <strong>${minutes} minutes</strong>.`) +
      `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 22px;"><tr><td align="center" style="background:${BRAND.orangeSoft};border:1px dashed ${BRAND.orange};border-radius:12px;padding:26px 10px;">
        <div style="font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:${BRAND.orange};margin-bottom:10px;">Verification code</div>
        <div style="font-family:'SF Mono',Menlo,Consolas,monospace;font-size:40px;font-weight:800;letter-spacing:.4em;padding-left:.4em;color:${BRAND.navy};">${esc(code)}</div>
      </td></tr></table>` +
      callout('<strong>Never share this code.</strong> The JR Security team will never ask you for it by phone, chat or email.', 'bad') +
      small(login ? 'Did not try to sign in? Your password may be compromised — change it right away.' : 'Did not ask for this? You can safely ignore this email — your password will not change.'),
  });
};

const passwordChanged = (ctx, { name }) =>
  make(ctx, 'Your JR Security password was changed', {
    preheader: 'Your password was just updated.',
    eyebrow: 'Account security',
    title: 'Password changed',
    body:
      p(`Hi <strong>${esc(firstName(name))}</strong>, the password for your ${NAME} account was just changed.`) +
      callout(`If this was you, there is nothing more to do. If it was <strong>not</strong> you, reset your password straight away and contact us at ${esc(ctx.contact?.email || '')}.`, 'info') +
      button('Sign in', `${ctx.storeUrl}/account`),
  });

const newsletterConfirm = (ctx, { confirmUrl }) =>
  make(ctx, `Confirm your subscription – ${NAME}`, {
    preheader: 'One tap to confirm your subscription.',
    eyebrow: 'Newsletter',
    title: 'Confirm your subscription',
    body:
      p('Thanks for signing up! Tap the button below to confirm your email address and join the list.') +
      button('Confirm subscription', confirmUrl) +
      small(`Button not working? Paste this link into your browser:<br/><a href="${esc(confirmUrl)}" style="color:${BRAND.orange};word-break:break-all;">${esc(confirmUrl)}</a>`) +
      small('If you did not sign up, just ignore this email and you will not be subscribed.'),
  });

const newsletterWelcome = (ctx) =>
  make(ctx, `You're on the list – ${NAME}`, {
    preheader: 'Subscription confirmed. Fresh catches, gear drops and coastal tips are on the way.',
    eyebrow: 'Newsletter',
    title: "You're on the list",
    body:
      p('Your subscription is confirmed. Expect new gear drops, charter news and coastal tips straight from the crew — never spam.') +
      button('Browse the shop', `${ctx.storeUrl}/shop`) +
      small('You can unsubscribe at any time using the link in our newsletters.'),
  });

const newsletterUnsubscribed = (ctx) =>
  make(ctx, `You've been unsubscribed – ${NAME}`, {
    preheader: "You won't receive our newsletter any more.",
    eyebrow: 'Newsletter',
    title: "You've been unsubscribed",
    body:
      p("Your email address has been removed from the JR Security newsletter, so you won't receive our updates any more.") +
      callout('This only affects marketing emails. You will still receive important emails about your orders and account.', 'info') +
      p('Changed your mind? You are always welcome back — just subscribe again from our website.') +
      button('Visit JR Security', ctx.storeUrl, { color: BRAND.navy }) +
      small(`Think this was a mistake? Contact us at ${esc(ctx.contact?.email || '')}.`),
  });

const newsletterCampaign = (ctx, { subject, heading, message, buttonLabel, buttonUrl, unsubscribeUrl }) => {
  const centred = (html) => `<div style="text-align:center;">${html}</div>`;
  const text = String(message || '')
    .split(/\r?\n\s*\r?\n/)
    .map((para) => `<p style="margin:0 0 18px;font-size:16px;line-height:1.75;color:${BRAND.text};text-align:center;">${paragraphs(para.trim())}</p>`)
    .join('');
  return make(ctx, subject, {
    preheader: String(message || '').replace(/\s+/g, ' ').slice(0, 110),
    eyebrow: 'JR Security news',
    title: heading || subject,
    signoff: true,
    footerNote: `You are receiving this email because you subscribed to the ${NAME} newsletter.${unsubscribeUrl ? `<br/><a href="${esc(unsubscribeUrl)}" style="color:${BRAND.muted};text-decoration:underline;">Unsubscribe</a>` : ''}`,
    body: centred(text + (buttonLabel && buttonUrl ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:8px auto 6px;"><tr><td bgcolor="${BRAND.orange}" style="border-radius:8px;"><a href="${esc(buttonUrl)}" style="display:inline-block;padding:14px 32px;font-family:${FONT};font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;">${esc(buttonLabel)}</a></td></tr></table>` : '')),
  });
};

module.exports = {
  welcome,
  otp,
  passwordChanged,
  newsletterConfirm,
  newsletterWelcome,
  newsletterUnsubscribed,
  newsletterCampaign,
};
