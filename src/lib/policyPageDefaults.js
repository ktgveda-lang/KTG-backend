'use strict';

const CONTACT = {
  email: '{{contact_email}}',
  phone: '{{contact_phone}}',
  address: '{{contact_address}}',
  returnAddress: '{{return_address}}',
};

const EMAIL = `<a href="mailto:${CONTACT.email}">${CONTACT.email}</a>`;
const PHONE = `<a href="tel:${CONTACT.phone}">${CONTACT.phone}</a>`;

const contactSection = (intro) => `<h2>Contact us</h2>
<p>${intro} Email ${EMAIL} or call ${PHONE}.</p>
<p>JR Security Cameras<br>${CONTACT.address}</p>`;

const POLICY_PAGE_DEFAULTS = [
  {
    title: 'Refund Policy',
    slug: 'refund-policy',
    seo: { metaDescription: 'Our 30-day refund and returns policy for JR Security fishing apparel and gear: eligibility, refunds, exchanges and how to send items back.' },
    isSystem: true,
    status: 'active',
    content: `<h2>Overview</h2>
<p>Our refund and returns policy lasts 30 days. If 30 days have passed since your purchase, we can’t offer you a full refund or exchange.</p>
<p>To be eligible for a return, your item must be unused and in the same condition that you received it. It must also be in the original packaging.</p>
<p>Several types of goods are exempt from being returned. Perishable goods such as food, flowers, newspapers or magazines cannot be returned. We also do not accept products that are intimate or sanitary goods, hazardous materials, or flammable liquids or gases.</p>
<p>Additional non-returnable items:</p>
<ul><li>Gift cards</li><li>Downloadable software products</li><li>Some health and personal care items</li></ul>
<p>To complete your return we require proof of purchase.</p>
<p>Please do not send your purchase back to the manufacturer.</p>
<p>There are certain situations where only partial refunds are granted:</p>
<ul><li>Book with obvious signs of use</li><li>CD, DVD, VHS tape, software, video game, cassette tape, or vinyl record that has been opened.</li><li>Any item not in its original condition, is damaged or missing parts for reasons not due to our error.</li><li>Any item that is returned more than 30 days after delivery</li></ul>
<h2>Refunds</h2>
<p>Once your return is received and inspected, we will send you an email to notify you that we have received your returned item. We will also notify you of the approval or rejection of your refund.</p>
<p>If you are approved, then your refund will be processed, and a credit will automatically be applied to your credit card or original method of payment, within a certain amount of days.</p>
<h2>Late or missing refunds</h2>
<p>If you haven’t received a refund yet, first check your bank account again.</p>
<p>Then contact your credit card company, it may take some time before your refund is officially posted.</p>
<p>Next contact your bank. There is often some processing time before a refund is posted.</p>
<p>If you’ve done all of this and you still have not received your refund yet, please contact us at ${EMAIL}.</p>
<h2>Sale items</h2>
<p>Only regular priced items may be refunded. Sale items cannot be refunded.</p>
<h2>Exchanges</h2>
<p>We only replace items if they are defective or damaged. If you need to exchange it for the same item, send us an email at ${EMAIL} and send your item to: ${CONTACT.returnAddress}.</p>
<h2>Gifts</h2>
<p>If the item was marked as a gift when purchased and shipped directly to you, you’ll receive a gift credit for the value of your return. Once the returned item is received, a gift certificate will be mailed to you.</p>
<p>If the item wasn’t marked as a gift when purchased, or the gift giver had the order shipped to themselves to give to you later, we will send a refund to the gift giver and they will find out about your return.</p>
<h2>Shipping returns</h2>
<p>To return your product, you should mail your product to: ${CONTACT.returnAddress}.</p>
<p>You will be responsible for paying for your own shipping costs for returning your item. Shipping costs are non-refundable. If you receive a refund, the cost of return shipping will be deducted from your refund.</p>
<p>Depending on where you live, the time it may take for your exchanged product to reach you may vary.</p>
<p>If you are returning more expensive items, you may consider using a trackable shipping service or purchasing shipping insurance. We don’t guarantee that we will receive your returned item.</p>
<h2>Need help?</h2>
<p>Contact us at ${EMAIL} for questions related to refunds and returns.</p>
<p>${PHONE} · ${CONTACT.address}</p>`,
  },
  {
    title: 'Privacy Policy',
    slug: 'privacy-policy',
    seo: { metaDescription: 'How JR Security Cameras collects, uses and protects your personal information.' },
    isSystem: true,
    status: 'active',
    content: `<h2>Overview</h2>
<p>JR Security Cameras ("we", "us") respects your privacy. This policy explains what personal information we collect when you visit our website or place an order, how we use it, and the choices you have.</p>
<h2>Information we collect</h2>
<ul><li><strong>Account and order details:</strong> name, email address, phone number, shipping and billing address.</li><li><strong>Payment information:</strong> processed securely by our payment provider. We never store full card numbers.</li><li><strong>Usage data:</strong> pages viewed, device and browser type, and approximate location, collected through cookies and similar technologies.</li></ul>
<h2>How we use your information</h2>
<ul><li>To process and deliver your orders and send order updates.</li><li>To provide customer support and handle returns.</li><li>To send newsletters and offers if you opt in — you can unsubscribe at any time.</li><li>To improve our website, products and security, and to prevent fraud.</li></ul>
<h2>Sharing</h2>
<p>We share information only with service providers that help us run the store (payment processing, shipping carriers, email delivery, analytics), and when required by law. We do not sell your personal information.</p>
<h2>Your choices</h2>
<p>You may request access to, correction of, or deletion of your personal data by contacting <strong>{{contact_email}}</strong>. California and other US state residents may have additional rights under applicable privacy laws, which we honor.</p>
<h2>Data security and retention</h2>
<p>We use industry-standard safeguards to protect your information and keep it only as long as needed to fulfil orders, meet legal obligations and resolve disputes.</p>
${contactSection('Questions about this policy?')}`,
  },
  {
    title: 'Shipping Policy',
    slug: 'shipping-policy',
    seo: { metaDescription: 'JR Security shipping methods, delivery times and rates for US orders.' },
    isSystem: true,
    status: 'active',
    content: `<h2>Where we ship</h2>
<p>We ship from our Tampa, Florida warehouse across the United States. Delivery times and costs are shown at checkout before you complete your purchase.</p>
<h2>Shipping methods</h2>
<ul><li><strong>USPS Ground Advantage</strong> — 2–5 business days.</li><li><strong>USPS Priority Mail</strong> — 1–3 business days.</li><li><strong>USPS Priority Mail Express</strong> — 1–2 days.</li></ul><p>The shipping price is the live USPS rate for your address and package, shown at checkout before you pay.</p>
<h2>Processing time</h2>
<p>Orders placed before 2 PM ET on business days ship the same day. Orders placed later, or on weekends and holidays, ship the next business day.</p>
<h2>Tracking</h2>
<p>You will receive an email with tracking details as soon as your order ships.</p>
<h2>Damaged or missing orders</h2>
<p>If your order arrives damaged or does not arrive within the estimated timeframe, contact <strong>{{contact_email}}</strong> within 14 days of the delivery estimate and we will make it right.</p>
${contactSection('Questions about your shipment?')}`,
  },
  {
    title: 'Terms of Service',
    slug: 'terms-of-service',
    seo: { metaDescription: 'The terms that apply when you use the JR Security website and place an order.' },
    isSystem: true,
    status: 'active',
    content: `<h2>Agreement to terms</h2>
<p>By accessing or using the JR Security Cameras website, you agree to these Terms of Service. Please read them carefully before placing an order.</p>
<h2>Orders and pricing</h2>
<p>All orders are subject to acceptance and availability. Prices are in US dollars and may change without notice. We reserve the right to cancel orders in cases of pricing errors, stock issues, or suspected fraud, in which case you will be refunded in full.</p>
<h2>Accounts</h2>
<p>You are responsible for keeping your account credentials secure and for all activity under your account. Provide accurate information and keep it up to date.</p>
<h2>Shipping and returns</h2>
<p>Shipping and returns are governed by our Shipping Policy and Refund Policy, which form part of these terms.</p>
<h2>Intellectual property</h2>
<p>All content on this site — including the JR Security name, logos, designs, images and text — is owned by or licensed to JR Security Cameras and may not be used without written permission.</p>
<h2>Limitation of liability</h2>
<p>To the fullest extent permitted by law, JR Security Cameras is not liable for indirect or consequential loss arising from use of our products or website. Fishing and outdoor activities carry inherent risk; use our gear responsibly.</p>
<h2>Governing law</h2>
<p>These terms are governed by the laws of the State of Florida, United States, without regard to conflict-of-law rules.</p>
${contactSection('Questions about these terms?')}`,
  },
  {
    title: 'Help Center',
    slug: 'help-center',
    seo: { metaDescription: 'JR Security Cameras Help Center: setup guides, 4G LTE & PoE troubleshooting, warranty claims, and support.' },
    isSystem: true,
    status: 'active',
    content: `<h2>How can we help?</h2>
<p>Welcome to the JR Security Cameras Help Center. Find quick answers on camera installation, 4G LTE activation, NVR pairing, and warranty support.</p>
<h2>Camera Setup &amp; Connectivity</h2>
<ul><li><strong>4G LTE Cameras:</strong> Insert an active nano-SIM card, power on the camera, and scan the QR code in the JR Security mobile app.</li><li><strong>PoE &amp; NVR Systems:</strong> Connect cameras directly to your NVR PoE ports using Cat5e/Cat6 cabling for automatic plug-and-play discovery.</li></ul>
<h2>Warranty &amp; RMA</h2>
<p>All JR Security hardware includes a 2-year official commercial warranty. Visit <strong>My Orders</strong> in your account to request a return or replacement.</p>
${contactSection('Need engineering assistance?')}`,
  },
];

const POLICY_SLUGS = POLICY_PAGE_DEFAULTS.map((p) => p.slug);

module.exports = { POLICY_PAGE_DEFAULTS, POLICY_SLUGS };
