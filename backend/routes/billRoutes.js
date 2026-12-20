const express = require('express');
const controller = require('../controllers/billController');

const router = express.Router();
router.get('/:token', controller.downloadPublicBill);

module.exports = router;
