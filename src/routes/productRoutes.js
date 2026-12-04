'use strict';
const express = require('express');
const router = express.Router();
const {
  create,
  getAll,
  getById,
  getBySlug,
  update,
  remove,
  updateStock,
  getFeatured,
  getPublic,
  search,
} = require('@controllers/productController');
const auth = require('@middlewares/authMiddleware');
const { upload, uploadProductMedia } = require('@services/fileUpload');

router.get('/public', getPublic);
router.get('/search', search);
router.get('/featured', getFeatured);
router.get('/slug/:slug', getBySlug);

router.post(
  '/upload-media',
  auth('admin', 'superadmin', 'manager'),
  upload.single('image'),
  (req, res) => {
    if (!req.file?.path) {
      return res.status(400).json({ status: false, message: 'Image file is required' });
    }
    return res.status(200).json({ status: true, data: { url: req.file.path } });
  },
);

router.post('/', auth('admin', 'superadmin', 'manager'), uploadProductMedia, create);
router.get('/', auth(), getAll);
router.get('/:id', auth(), getById);
router.put('/:id', auth('admin', 'superadmin', 'manager'), uploadProductMedia, update);
router.delete('/:id', auth('admin', 'superadmin'), remove);
router.patch('/:id/stock', auth('admin', 'superadmin', 'manager'), updateStock);

module.exports = router;
