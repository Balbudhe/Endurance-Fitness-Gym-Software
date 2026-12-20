const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Gym = require('../models/platform/Gym');
const { uploadRoot, ensureDir, persistLocalFile } = require('../config/cloudStorage');
const { generateMembershipBillPdf, formatDate } = require('./billPdfService');
const { sendMail, isSmtpConfigured, sanitizeForEmail } = require('./emailService');
const {
  buildWhatsAppUrl,
  isWhatsAppApiConfigured,
  sendWhatsAppApiDocument,
} = require('../utils/whatsapp');

const billDir = () => {
  const dir = path.join(uploadRoot(), 'bills');
  ensureDir(dir);
  return dir;
};

const publicAppBase = (req) => {
  const origin = String(req?.get?.('origin') || '').trim().replace(/\/$/, '');
  const configured = String(process.env.FRONTEND_URL || '').trim().replace(/\/$/, '');
  const candidate = origin || configured || 'https://localhost:5173';
  try {
    const url = new URL(candidate);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.origin;
  } catch {
    /* use fallback */
  }
  return configured || 'https://localhost:5173';
};

const billPublicUrl = (req, token) => `${publicAppBase(req)}/api/bills/${token}`;

const planDuration = (plan) => {
  if (!plan) return '';
  const value = Number(plan.durationValue) || 0;
  const unit = String(plan.durationUnit || 'month').replace(/s$/, '');
  return `${value} ${unit}${value === 1 ? '' : 's'}`;
};

const branchAddress = (branch) =>
  [branch?.address, branch?.city, branch?.state, branch?.pincode].filter(Boolean).join(', ');

const nextBillNumber = async (Payment) => {
  const year = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric' });
  const prefix = `EFC-${year}-`;
  const latest = await Payment.findOne({ billNumber: new RegExp(`^${prefix}`) })
    .sort({ billNumber: -1 })
    .select('billNumber')
    .lean();
  const last = latest?.billNumber ? Number(String(latest.billNumber).slice(prefix.length)) : 0;
  const next = Number.isFinite(last) ? last + 1 : 1;
  return `${prefix}${String(next).padStart(5, '0')}`;
};

const loadBillData = async (models, payment, gym) => {
  const [member, branch, membership] = await Promise.all([
    models.Member.findById(payment.memberId).lean(),
    models.Branch.findById(payment.branchId).lean(),
    payment.membershipId
      ? models.Membership.findById(payment.membershipId).lean()
      : models.Membership.findOne({ memberId: payment.memberId }).sort({ createdAt: -1 }).lean(),
  ]);

  const plan = membership?.membershipPlanId
    ? await models.MembershipPlan.findById(membership.membershipPlanId).lean()
    : null;

  const trainerId =
    member?.assignedTrainerId || payment.createdByTrainerId || membership?.createdByTrainerId || null;
  const trainer = trainerId ? await models.Trainer.findById(trainerId).select('name phone').lean() : null;

  let collectedBy = 'Admin';
  if (payment.recordedByRole === 'TRAINER') {
    const collector =
      payment.createdByTrainerId && String(payment.createdByTrainerId) !== String(trainerId)
        ? await models.Trainer.findById(payment.createdByTrainerId).select('name').lean()
        : trainer;
    collectedBy = collector?.name || 'Trainer';
  }

  return {
    billNumber: payment.billNumber,
    paidAt: payment.paidAt || payment.createdAt,
    gymName: gym?.name || 'Endurance Fitness Club',
    gymPhone: gym?.phone || '',
    gymEmail: gym?.email || '',
    branchName: branch?.name || '',
    branchAddress: branchAddress(branch),
    branchPhone: branch?.phone || '',
    memberName: member?.name || payment.memberSnapshot?.name || 'Member',
    memberCode: member?.memberCode || payment.memberSnapshot?.memberCode || '',
    memberPhone: member?.phone || payment.memberSnapshot?.phone || '',
    memberEmail: member?.email || payment.memberSnapshot?.email || '',
    planName: plan?.name || payment.memberSnapshot?.planName || 'Membership payment',
    planDuration: planDuration(plan),
    startDate: membership?.startDate || member?.joiningDate || payment.memberSnapshot?.startDate,
    expiryDate: membership?.expiryDate || member?.expiryDate || payment.memberSnapshot?.expiryDate,
    trainerName: trainer?.name || payment.memberSnapshot?.trainerName || '',
    collectedBy,
    method: payment.method,
    amount: payment.amount,
    reference: payment.reference || '',
    notes: payment.notes || '',
  };
};

const ensureBillFile = async (models, payment, gym) => {
  const doc = payment.billNumber ? payment : await models.MembershipPayment.findById(payment._id);
  if (!doc) {
    const error = new Error('Payment not found');
    error.status = 404;
    throw error;
  }

  if (!doc.billNumber || !doc.billToken) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      doc.billNumber = await nextBillNumber(models.MembershipPayment);
      doc.billToken = crypto.randomBytes(24).toString('hex');
      try {
        await doc.save();
        break;
      } catch (error) {
        if (error?.code !== 11000 || attempt === 4) throw error;
      }
    }
  }

  const bill = await loadBillData(models, doc, gym);
  const pdf = await generateMembershipBillPdf(bill);
  const filename = `${doc.gymId || gym?._id || 'gym'}-${doc.billNumber}.pdf`;
  const filePath = path.join(billDir(), filename);
  fs.writeFileSync(filePath, pdf);
  await persistLocalFile('bills', filename, filePath, 'application/pdf');
  doc.billPath = filename;
  await doc.save();
  return { payment: doc, bill, pdf, filePath };
};

const billEmailText = (bill, url) =>
  [
    `Hi ${bill.memberName},`,
    '',
    `Thank you for your membership payment at ${bill.gymName}.`,
    '',
    `Bill number: ${bill.billNumber}`,
    `Amount: ₹${Number(bill.amount || 0).toLocaleString('en-IN')}`,
    `Payment method: ${bill.method === 'online' ? 'Online' : 'Cash'}`,
    bill.reference ? `Reference: ${bill.reference}` : null,
    `Plan: ${bill.planName}`,
    `Valid till: ${formatDate(bill.expiryDate)}`,
    `Trainer: ${bill.trainerName || 'Not assigned'}`,
    `Collected by: ${bill.collectedBy}`,
    '',
    `Your membership bill is attached. You can also open it here: ${url}`,
    '',
    'Endurance Fitness Club',
  ]
    .filter((line) => line !== null)
    .join('\n');

const billWhatsAppText = (bill, url) =>
  [
    `Hi ${bill.memberName},`,
    '',
    `Thank you for paying at ${bill.gymName}.`,
    `Bill: ${bill.billNumber}`,
    `Amount: ₹${Number(bill.amount || 0).toLocaleString('en-IN')}`,
    `Paid by: ${bill.method === 'online' ? 'Online' : 'Cash'}`,
    bill.reference ? `Reference: ${bill.reference}` : null,
    `Plan: ${bill.planName}`,
    `Valid till: ${formatDate(bill.expiryDate)}`,
    `Trainer: ${bill.trainerName || 'Not assigned'}`,
    '',
    `Your membership bill PDF is attached.`,
    `Download your bill PDF:`,
    url,
  ]
    .filter((line) => line !== null)
    .join('\n');

const sendBillEmail = async ({ bill, pdf, url, gym }) => {
  if (!bill.memberEmail) return { sent: false, reason: 'no_email' };
  if (!isSmtpConfigured()) return { sent: false, reason: 'not_configured' };

  const subject = sanitizeForEmail(`Membership bill ${bill.billNumber} from ${bill.gymName}`);
  const text = billEmailText(bill, url);
  await sendMail({
    to: bill.memberEmail,
    subject,
    text,
    fromName: gym?.name || bill.gymName,
    attachments: [
      {
        filename: `${bill.billNumber}.pdf`,
        content: pdf,
        contentType: 'application/pdf',
      },
    ],
  });
  return { sent: true };
};

const sendBillWhatsApp = async ({ bill, pdf, url, filePath }) => {
  const message = billWhatsAppText(bill, url);
  const whatsappUrl = bill.memberPhone ? buildWhatsAppUrl(bill.memberPhone, message) : null;
  if (!bill.memberPhone) {
    return { sent: false, reason: 'no_phone', whatsappUrl: null, message };
  }
  if (!isWhatsAppApiConfigured()) {
    return { sent: false, reason: 'open_whatsapp', whatsappUrl, message };
  }

  const result = await sendWhatsAppApiDocument({
    to: bill.memberPhone,
    filePath,
    filename: `${bill.billNumber}.pdf`,
    caption: message,
    pdf,
  });
  return {
    sent: !!result.sent,
    reason: result.sent ? null : result.reason || 'whatsapp_api_failed',
    whatsappUrl,
    message,
  };
};

const issueAndDeliverMembershipBill = async (req, paymentId) => {
  const gym = req.gym || (await Gym().findById(req.user?.gymId));
  const payment = await req.models.MembershipPayment.findById(paymentId);
  if (!payment) return null;

  const { payment: saved, bill, pdf, filePath } = await ensureBillFile(req.models, payment, gym);
  const url = billPublicUrl(req, saved.billToken);

  if (req.skipBillNotify) {
    return {
      paymentId: String(saved._id),
      billNumber: saved.billNumber,
      billUrl: url,
      amount: saved.amount,
      method: saved.method,
      memberName: bill.memberName,
      memberPhone: bill.memberPhone,
      memberEmail: bill.memberEmail,
      trainerName: bill.trainerName,
      filePath,
      emailSent: false,
      whatsappSent: false,
    };
  }

  let email = { sent: false, reason: 'not_attempted' };
  try {
    email = await sendBillEmail({ bill, pdf, url, gym });
  } catch (error) {
    email = { sent: false, reason: error.message };
  }

  let whatsapp = { sent: false, reason: 'not_attempted', whatsappUrl: null, message: '' };
  try {
    whatsapp = await sendBillWhatsApp({ bill, pdf, url, filePath });
  } catch (error) {
    whatsapp = {
      sent: false,
      reason: error.message,
      whatsappUrl: bill.memberPhone ? buildWhatsAppUrl(bill.memberPhone, billWhatsAppText(bill, url)) : null,
      message: billWhatsAppText(bill, url),
    };
  }

  saved.billEmailSent = !!email.sent;
  saved.billWhatsappSent = !!whatsapp.sent;
  saved.billEmailError = email.sent ? '' : email.reason || '';
  saved.billWhatsappError = whatsapp.sent ? '' : whatsapp.reason || '';
  await saved.save();

  return {
    paymentId: String(saved._id),
    billNumber: saved.billNumber,
    billUrl: url,
    amount: saved.amount,
    method: saved.method,
    memberName: bill.memberName,
    memberPhone: bill.memberPhone,
    memberEmail: bill.memberEmail,
    trainerName: bill.trainerName,
    emailSent: !!email.sent,
    emailReason: email.sent ? null : email.reason,
    whatsappSent: !!whatsapp.sent,
    whatsappReason: whatsapp.sent ? null : whatsapp.reason,
    whatsappUrl: whatsapp.whatsappUrl,
    whatsappMessage: whatsapp.message,
  };
};

const prepareMembershipBill = async (req, paymentId) => {
  const gym = req.gym || (await Gym().findById(req.user?.gymId));
  const payment = await req.models.MembershipPayment.findById(paymentId);
  if (!payment) return null;
  const { payment: saved, bill } = await ensureBillFile(req.models, payment, gym);
  const url = billPublicUrl(req, saved.billToken);
  const message = billWhatsAppText(bill, url);
  return {
    paymentId: String(saved._id),
    billNumber: saved.billNumber,
    billUrl: url,
    amount: saved.amount,
    method: saved.method,
    memberName: bill.memberName,
    memberPhone: bill.memberPhone,
    memberEmail: bill.memberEmail,
    trainerName: bill.trainerName,
    emailSent: !!saved.billEmailSent,
    emailReason: saved.billEmailSent ? null : saved.billEmailError || null,
    whatsappSent: !!saved.billWhatsappSent,
    whatsappReason: saved.billWhatsappSent ? null : saved.billWhatsappError || 'open_whatsapp',
    whatsappUrl: bill.memberPhone ? buildWhatsAppUrl(bill.memberPhone, message) : null,
    whatsappMessage: message,
  };
};

const safeIssueAndDeliverMembershipBill = async (req, paymentId) => {
  try {
    return await issueAndDeliverMembershipBill(req, paymentId);
  } catch (error) {
    console.error('Membership bill failed:', error.message);
    return {
      paymentId: String(paymentId),
      error: error.message || 'Could not create bill',
    };
  }
};

module.exports = {
  ensureBillFile,
  issueAndDeliverMembershipBill,
  prepareMembershipBill,
  safeIssueAndDeliverMembershipBill,
  billPublicUrl,
  loadBillData,
};
