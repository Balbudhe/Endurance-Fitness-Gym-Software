const fs = require('fs');
const path = require('path');
const asyncHandler = require('../utils/asyncHandler');
const Gym = require('../models/platform/Gym');
const { getGymConnection } = require('../config/databaseManager');
const { registerGymModels } = require('../models/gym');
const { uploadRoot } = require('../config/cloudStorage');
const {
  ensureBillFile,
  prepareMembershipBill,
  safeIssueAndDeliverMembershipBill,
} = require('../services/billService');

const sendPdf = (res, filePath, billNumber) => {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${billNumber || 'membership-bill'}.pdf"`);
  fs.createReadStream(filePath).pipe(res);
};

exports.downloadPublicBill = asyncHandler(async (req, res) => {
  const token = String(req.params.token || '').trim();
  if (!/^[a-f0-9]{32,}$/i.test(token)) {
    return res.status(404).json({ message: 'Bill not found' });
  }

  const connection = await getGymConnection();
  const models = registerGymModels(connection);
  const payment = await models.MembershipPayment.findOne({ billToken: token });
  if (!payment) return res.status(404).json({ message: 'Bill not found' });

  const gym = await Gym().findById(payment.gymId);
  const { filePath, payment: saved } = await ensureBillFile(models, payment, gym);
  sendPdf(res, filePath, saved.billNumber);
});

exports.downloadPaymentBill = asyncHandler(async (req, res) => {
  const payment = await req.models.MembershipPayment.findOne({
    _id: req.params.id,
    ...req.branchFilter,
  });
  if (!payment) return res.status(404).json({ message: 'Payment not found' });

  const { filePath, payment: saved } = await ensureBillFile(req.models, payment, req.gym);
  sendPdf(res, filePath, saved.billNumber);
});

exports.preparePaymentBill = asyncHandler(async (req, res) => {
  const payment = await req.models.MembershipPayment.findOne({
    _id: req.params.id,
    ...req.branchFilter,
  });
  if (!payment) return res.status(404).json({ message: 'Payment not found' });
  const bill = await prepareMembershipBill(req, payment._id);
  res.json({ bill });
});

exports.resendPaymentBill = asyncHandler(async (req, res) => {
  const payment = await req.models.MembershipPayment.findOne({
    _id: req.params.id,
    ...req.branchFilter,
  });
  if (!payment) return res.status(404).json({ message: 'Payment not found' });

  const bill = await safeIssueAndDeliverMembershipBill(req, payment._id);
  res.json({ bill });
});

exports.resolveBillPath = (filename) => path.join(uploadRoot(), 'bills', path.basename(filename || ''));
