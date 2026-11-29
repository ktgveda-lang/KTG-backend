'use strict';
const express = require('express');
const router = express.Router();
const {
  create,
  getAll,
  getById,
  getBySlug,
  getPolicyPages,
  update,
  remove,
  seedPages,
} = require('@controllers/cmsController');
const auth = require('@middlewares/authMiddleware');

router.get('/public/:slug', getBySlug);

router.post('/seed', auth('admin', 'superadmin'), seedPages);
router.get('/policies', auth('admin', 'superadmin', 'manager'), getPolicyPages);
router.post('/', auth('admin', 'superadmin', 'manager'), create);
router.get('/', auth('admin', 'superadmin', 'manager'), getAll);
router.get('/:id', auth('admin', 'superadmin', 'manager'), getById);
router.put('/:id', auth('admin', 'superadmin', 'manager'), update);
router.delete('/:id', auth('admin', 'superadmin'), remove);

module.exports = router;
