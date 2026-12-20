const express = require('express');
const { auth } = require('../middleware/authMiddleware');
const { tenant } = require('../middleware/tenantMiddleware');
const { findStoredFile } = require('../config/cloudStorage');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();
router.use(auth, tenant);

router.get(
  '/:folder/:filename',
  asyncHandler(async (req, res) => {
    const stored = await findStoredFile(req.params.folder, req.params.filename);
    if (!stored) {
      return res.status(404).json({ message: 'File not found' });
    }
    if (!req.params.filename.startsWith(String(req.user.gymId))) {
      return res.status(403).json({ message: 'Access denied' });
    }
    if (stored.contentType) res.setHeader('Content-Type', stored.contentType);
    res.sendFile(stored.filePath);
  })
);

module.exports = router;
