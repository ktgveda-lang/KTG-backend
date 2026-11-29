const authRoutes = require('@routes/authRoutes');
const productRoutes = require('@routes/productRoutes');
const collectionRoutes = require('@routes/collectionRoutes');
const orderRoutes = require('@routes/orderRoutes');
const reviewRoutes = require('@routes/reviewRoutes');
const faqQuestionRoutes = require('@routes/faqQuestionRoutes');
const cmsRoutes = require('@routes/cmsRoutes');
const settingsRoutes = require('@routes/settingsRoutes');
const dashboardRoutes = require('@routes/dashboardRoutes');
const reportRoutes = require('@routes/reportRoutes');
const notificationRoutes = require('@routes/notificationRoutes');
const leadRoutes = require('@routes/leadRoutes');

module.exports = (app) => {
  app.use('/auth', authRoutes);
  app.use('/products', productRoutes);
  app.use('/collections', collectionRoutes);
  app.use('/orders', orderRoutes);
  app.use('/reviews', reviewRoutes);
  app.use('/contact-us', faqQuestionRoutes);
  app.use('/faq-questions', faqQuestionRoutes);
  app.use('/cms', cmsRoutes);
  app.use('/settings', settingsRoutes);
  app.use('/dashboard', dashboardRoutes);
  app.use('/reports', reportRoutes);
  app.use('/notifications', notificationRoutes);
  app.use('/leads', leadRoutes);
};
