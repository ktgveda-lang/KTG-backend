'use strict';

const CONTACT = {
  email: '{{contact_email}}',
  phone: '{{contact_phone}}',
  address: '{{contact_address}}',
  returnAddress: '{{return_address}}',
};

const EMAIL = `<a href="mailto:${CONTACT.email}">${CONTACT.email}</a>`;

const POLICY_PAGE_DEFAULTS = [
  {
    title: 'Privacy Policy',
    slug: 'privacy-policy',
    seo: {
      metaDescription:
        'Learn how KTG Veda collects, uses, and protects your personal information when you visit our Ayurvedic wellness store.',
    },
    isSystem: true,
    status: 'active',
    content: `<h2>1. Information We Collect</h2>
<p>When you visit KTG Veda, create an account, place an order, or submit an enquiry, we may collect your name, email address, phone number, shipping address, and order details.</p>
<h2>2. How We Use Your Information</h2>
<p>We use your information to process orders, respond to customer enquiries, improve our Ayurvedic formulations and website experience, and send essential order or account notifications.</p>
<h2>3. Data Protection</h2>
<p>We implement industry-standard security measures to protect your personal data. We never sell or rent your personal information to third parties.</p>
<h2>4. Contact Us</h2>
<p>If you have questions about this Privacy Policy, please email us at ${EMAIL}.</p>
<p>KTG Veda<br/>${CONTACT.address}</p>`,
  },
  {
    title: 'Terms of Service',
    slug: 'terms-of-service',
    seo: {
      metaDescription:
        'Terms and Conditions governing the use of KTG Veda website and purchase of our Ayurvedic wellness products.',
    },
    isSystem: true,
    status: 'active',
    content: `<h2>1. Acceptance of Terms</h2>
<p>By accessing and using the KTG Veda website, you agree to comply with and be bound by these Terms of Service.</p>
<h2>2. Wellness Disclaimer</h2>
<p>Our Ayurvedic formulations are crafted from natural herbs for general wellness support. They are not intended to diagnose, treat, cure, or prevent any disease. Please consult a qualified healthcare practitioner before starting any new supplement.</p>
<h2>3. Orders &amp; Pricing</h2>
<p>All prices are subject to change without notice. We reserve the right to limit quantities or cancel orders in case of pricing errors or stock unavailability.</p>
<h2>4. Contact</h2>
<p>For questions regarding these terms, contact us at ${EMAIL}.</p>`,
  },
  {
    title: 'Shipping Policy',
    slug: 'shipping-policy',
    seo: {
      metaDescription:
        'Shipping timelines, dispatch process, and delivery information for KTG Veda Ayurvedic orders.',
    },
    isSystem: true,
    status: 'active',
    content: `<h2>1. Order Processing</h2>
<p>All KTG Veda orders are packed with care and dispatched within 1–2 business days (excluding Sundays and public holidays).</p>
<h2>2. Delivery Timelines</h2>
<p>Standard delivery across India typically takes 3–7 business days depending on your location.</p>
<h2>3. Order Tracking</h2>
<p>Once your order is shipped, tracking details will be shared via email or SMS.</p>
<h2>4. Support</h2>
<p>For shipping assistance, reach out to ${EMAIL}.</p>`,
  },
  {
    title: 'Refund Policy',
    slug: 'refund-policy',
    seo: {
      metaDescription:
        'KTG Veda return, replacement, and refund policy for damaged or unopened Ayurvedic wellness products.',
    },
    isSystem: true,
    status: 'active',
    content: `<h2>1. Eligibility for Returns</h2>
<p>Due to the personal and consumable nature of Ayurvedic products, returns are accepted within 7 days of delivery only if the product is unopened, unused, and in its original sealed packaging, or if it arrived damaged/incorrect.</p>
<h2>2. How to Request a Return</h2>
<p>Please email ${EMAIL} with your order number and photos of the package if damaged.</p>
<h2>3. Refunds</h2>
<p>Once your return is inspected and approved, the refund will be processed to your original payment method within 5–7 business days.</p>`,
  },
];

const POLICY_SLUGS = POLICY_PAGE_DEFAULTS.map((p) => p.slug);

module.exports = {
  POLICY_PAGE_DEFAULTS,
  POLICY_SLUGS,
};
