'use strict';
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const passport = require('passport');
const connectDB = require('@config/db');
const rateLimit = require('@middlewares/rateLimit');
const { sanitizeRequest } = require('@middlewares/sanitize');
const activityLogger = require('@middlewares/activityLogger');

require('dotenv').config({ quiet: true });
require('@config/passport');

const app = express();
const isProd = process.env.NODE_ENV === 'production';

app.set('trust proxy', 1);
app.disable('x-powered-by');

connectDB();

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(sanitizeRequest);

const allowedOrigins = [
  process.env.STOREFRONT_URL,
  process.env.ADMIN_URL,
  ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
]
  .map((o) => String(o || '').trim().replace(/\/$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      const clean = origin.replace(/\/$/, '');
      if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(clean)) {
        return cb(null, true);
      }
      if (/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(clean)) {
        return cb(null, true);
      }
      if (allowedOrigins.includes(clean)) {
        return cb(null, true);
      }
      return cb(new Error('Not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key', 'Idempotency-Key'],
  }),
);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    hsts: isProd ? { maxAge: 63072000, includeSubDomains: true, preload: true } : false,
  }),
);

app.use(morgan(isProd ? 'combined' : 'dev'));
app.use(rateLimit({ windowMs: 60 * 1000, max: 120, message: 'Too many requests. Please slow down.' }));
app.use(passport.initialize());
app.use(activityLogger);

const routes = require('./routes');
routes(app);

app.get('/', (_req, res) => {
  res.status(200).json({ status: 'OK', brand: 'KTG Veda' });
});

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (!isProd || status < 500) {
    console.error('[Error]', err.message);
  } else {
    console.error('[Error]', err);
  }
  const safeMessage = isProd && status >= 500 ? 'Internal server error' : err.message || 'Something went wrong!';
  res.status(status).json({
    status: false,
    error: safeMessage,
    message: safeMessage,
  });
});

module.exports = app;
