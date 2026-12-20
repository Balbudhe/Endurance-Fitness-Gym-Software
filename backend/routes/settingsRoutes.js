const express = require('express');
const { auth } = require('../middleware/authMiddleware');
const { tenant } = require('../middleware/tenantMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { setUploadFolder, upload, persistUpload } = require('../config/cloudStorage');
const controller = require('../controllers/settingsController');

const router = express.Router();
router.use(auth, tenant);

router.get('/', requireRole('OWNER'), controller.getSettings);
router.put('/', requireRole('OWNER'), controller.updateSettings);
router.post(
  '/photo',
  requireRole('OWNER'),
  setUploadFolder('owners'),
  upload.single('profilePhoto'),
  persistUpload,
  controller.updatePhoto
);
router.delete('/photo', requireRole('OWNER'), controller.removePhoto);
router.put('/profile', controller.updateProfile);

module.exports = router;
