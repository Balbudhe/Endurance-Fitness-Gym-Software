const express = require('express');
const { auth } = require('../middleware/authMiddleware');
const { tenant } = require('../middleware/tenantMiddleware');
const { branchScope } = require('../middleware/branchMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const controller = require('../controllers/alertController');

const router = express.Router();
router.use(auth, tenant, branchScope);

router.get('/audiences', requireRole('OWNER', 'TRAINER'), controller.listAudiences);
router.get('/members', requireRole('OWNER', 'TRAINER'), controller.listMembers);
router.get('/templates', requireRole('OWNER', 'TRAINER'), controller.listTemplates);
router.post('/send', requireRole('OWNER', 'TRAINER'), controller.sendAlert);
router.get('/campaigns', requireRole('OWNER', 'TRAINER'), controller.listCampaigns);
router.get('/campaigns/:id', requireRole('OWNER', 'TRAINER'), controller.getCampaign);

router.get('/notifications', requireRole('OWNER'), controller.listNotifications);
router.patch('/notifications/read-all', requireRole('OWNER'), controller.markAllNotificationsRead);
router.patch('/notifications/:id/read', requireRole('OWNER'), controller.markNotificationRead);

module.exports = router;
