'use strict';
const CmsPage = require('@models/CmsPage');
const response = require('@responses');
const { POLICY_PAGE_DEFAULTS, POLICY_SLUGS } = require('../lib/policyPageDefaults');
const { getContact, fillContactTokens } = require('../lib/siteContact');

const SYSTEM_PAGES = [
  { title: 'About Us', slug: 'about-us', content: '<h1>About Us</h1><p>Coming soon.</p>', isSystem: true },
  { title: 'Contact Us', slug: 'contact-us', content: '<h1>Contact Us</h1><p>Coming soon.</p>', isSystem: true },
];

const seedSystemPages = async () => {
  for (const page of SYSTEM_PAGES) {
    await CmsPage.updateOne({ slug: page.slug }, { $setOnInsert: page }, { upsert: true });
  }
};

const seedPolicyPages = async () => {
  for (const page of POLICY_PAGE_DEFAULTS) {
    const exists = await CmsPage.findOne({ slug: page.slug });
    if (!exists) {
      await CmsPage.create(page);
    }
  }
};

module.exports = {
  create: async (req, res) => {
    try {
      const payload = { ...req.body, lastUpdatedBy: req.user._id };

      if (!payload.slug && payload.title) {
        payload.slug = payload.title
          .toLowerCase()
          .replace(/\s+/g, '-')
          .replace(/[^a-z0-9-]/g, '');
      }

      const exists = await CmsPage.findOne({ slug: payload.slug });
      if (exists) return response.conflict(res, { message: 'Page with this slug already exists' });

      const page = await CmsPage.create(payload);
      return response.created(res, { message: 'Page created', data: page });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getAll: async (req, res) => {
    try {
      await seedSystemPages();
      await seedPolicyPages();

      const { status, search } = req.query;
      const filter = {};
      if (status) filter.status = status;
      if (search) filter.title = { $regex: search, $options: 'i' };

      const pages = await CmsPage.find(filter)
        .select('-content')
        .populate('lastUpdatedBy', 'fullname')
        .sort({ isSystem: -1, title: 1 });

      return response.ok(res, { data: pages });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getById: async (req, res) => {
    try {
      const page = await CmsPage.findById(req.params.id).populate('lastUpdatedBy', 'fullname');
      if (!page) return response.notFound(res, { message: 'Page not found' });
      return response.ok(res, { data: page });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getPolicyPages: async (req, res) => {
    try {
      await seedPolicyPages();

      const pages = await CmsPage.find({ slug: { $in: POLICY_SLUGS } }).populate(
        'lastUpdatedBy',
        'fullname',
      );

      const ordered = POLICY_SLUGS.map((slug) => pages.find((p) => p.slug === slug)).filter(Boolean);

      return response.ok(res, { data: ordered });
    } catch (error) {
      return response.error(res, error);
    }
  },

  getBySlug: async (req, res) => {
    try {
      await seedSystemPages();
      await seedPolicyPages();

      const page = await CmsPage.findOne({ slug: req.params.slug, status: 'active' }).select(
        '-lastUpdatedBy -isSystem',
      );
      if (!page) return response.notFound(res, { message: 'Page not found' });
      const contact = await getContact();
      const data = page.toObject();
      data.content = fillContactTokens(data.content, contact);
      return response.ok(res, { data });
    } catch (error) {
      return response.error(res, error);
    }
  },

  update: async (req, res) => {
    try {
      const payload = { ...req.body, lastUpdatedBy: req.user._id };

      const existing = await CmsPage.findById(req.params.id);
      if (!existing) return response.notFound(res, { message: 'Page not found' });

      if (existing.isSystem) delete payload.slug;

      Object.assign(existing, payload);
      await existing.save();

      return response.ok(res, { message: 'Page updated', data: existing });
    } catch (error) {
      return response.error(res, error);
    }
  },

  remove: async (req, res) => {
    try {
      const page = await CmsPage.findById(req.params.id);
      if (!page) return response.notFound(res, { message: 'Page not found' });

      if (page.isSystem) {
        return response.badReq(res, { message: 'System pages cannot be deleted' });
      }

      await page.deleteOne();
      return response.ok(res, { message: 'Page deleted' });
    } catch (error) {
      return response.error(res, error);
    }
  },

  seedPages: async (req, res) => {
    try {
      await seedSystemPages();
      await seedPolicyPages();
      return response.ok(res, { message: 'System pages seeded successfully' });
    } catch (error) {
      return response.error(res, error);
    }
  },
};
