'use strict';
const express = require('express');
const multer = require('multer');
const path = require('path');
const router = express.Router();
const leadController = require('@controllers/leadController');
const auth = require('@middlewares/authMiddleware');

const adminAuth = auth('admin', 'superadmin', 'manager');

const sheetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (['.xlsx', '.xls', '.csv'].includes(ext)) return cb(null, true);
    return cb(new Error('Only .xlsx, .xls, and .csv files are allowed'));
  },
});

router.get('/stats', adminAuth, leadController.getStats);
router.get('/follow-ups', adminAuth, leadController.getFollowUps);
router.get('/export', adminAuth, leadController.exportLeads);
router.get('/import/history', adminAuth, leadController.getImportHistory);
router.post('/import/preview', adminAuth, sheetUpload.single('file'), leadController.previewImport);
router.post('/import/commit', adminAuth, sheetUpload.single('file'), leadController.commitImport);
router.post('/bulk', adminAuth, leadController.bulkAction);

router.get('/', adminAuth, leadController.getAll);
router.post('/', adminAuth, leadController.create);
router.get('/:id', adminAuth, leadController.getById);
router.put('/:id', adminAuth, leadController.update);
router.put('/:id/status', adminAuth, leadController.updateStatus);
router.post('/:id/calls', adminAuth, leadController.logCall);
router.post('/:id/notes', adminAuth, leadController.addNote);
router.post('/:id/follow-ups', adminAuth, leadController.scheduleFollowUp);
router.put('/:id/follow-ups/:followUpId', adminAuth, leadController.updateFollowUpStatus);
router.post('/:id/convert', adminAuth, leadController.convertLead);

module.exports = router;
