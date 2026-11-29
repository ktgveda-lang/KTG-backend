'use strict';
const express = require('express');
const router = express.Router();
const {
  create,
  getAll,
  getTree,
  getById,
  getBySlug,
  getSubcollections,
  update,
  addProducts,
  removeProducts,
  remove,
} = require('@controllers/collectionController');
const auth = require('@middlewares/authMiddleware');
const { upload } = require('@services/fileUpload');

const collectionUpload = upload.fields([
  { name: 'image', maxCount: 1 },
  { name: 'banner', maxCount: 1 },
]);

router.get('/public/tree', getTree);
router.get('/public/slug/:slug', getBySlug);
router.get('/public/:id/subcollections', getSubcollections);

router.post('/', auth('admin', 'superadmin', 'manager'), collectionUpload, create);
router.get('/', auth(), getAll);
router.get('/:id', auth(), getById);
router.get('/:id/subcollections', auth(), getSubcollections);
router.put('/:id', auth('admin', 'superadmin', 'manager'), collectionUpload, update);
router.patch('/:id/products/add', auth('admin', 'superadmin', 'manager'), addProducts);
router.patch('/:id/products/remove', auth('admin', 'superadmin', 'manager'), removeProducts);
router.delete('/:id', auth('admin', 'superadmin'), remove);

module.exports = router;
