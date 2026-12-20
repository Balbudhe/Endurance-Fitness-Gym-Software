const express = require('express');
const { auth } = require('../middleware/authMiddleware');
const { tenant } = require('../middleware/tenantMiddleware');
const { branchScope } = require('../middleware/branchMiddleware');
const { setUploadFolder, upload, persistUpload } = require('../config/cloudStorage');
const { requireRole } = require('../middleware/roleMiddleware');
const controller = require('../controllers/memberController');

const router = express.Router();
router.use(auth, tenant, branchScope);

router.get('/', controller.listMembers);
router.get('/birthdays', controller.listBirthdays);
router.get('/lookup', controller.lookupMember);
router.post('/', setUploadFolder('members'), upload.single('profilePhoto'), persistUpload, controller.createMember);
router.get('/:id', controller.getMember);
router.put('/:id', setUploadFolder('members'), upload.single('profilePhoto'), persistUpload, controller.updateMember);
router.patch('/:id/assign-trainer', controller.assignTrainer);
router.post('/:id/send-reminder', controller.sendReminder);
router.delete('/:id', requireRole('OWNER'), controller.deleteMember);

module.exports = router;
