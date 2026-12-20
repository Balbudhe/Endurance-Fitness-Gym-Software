const fs = require('fs');
const { formatDate } = require('./billPdfService');
const { ensureBillFile, billPublicUrl } = require('./billService');
const { sendMail, isSmtpConfigured, sanitizeForEmail } = require('./emailService');
const {
  buildWhatsAppUrl,
  isWhatsAppApiConfigured,
  sendWhatsAppApiDocument,
  sendWhatsAppApiMessage,
} = require('../utils/whatsapp');

const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`;

const idOf = (value) => (value && typeof value === 'object' ? value._id || value.id || null : value);

const loadWelcomeContext = async (req, member) => {
  const branchId = idOf(member.branchId);
  const membershipId = idOf(member.membershipId);
  const trainerId = idOf(member.assignedTrainerId);
  const [branch, membership] = await Promise.all([
    branchId ? req.models.Branch.findById(branchId).lean() : null,
    membershipId ? req.models.Membership.findById(membershipId).lean() : null,
  ]);
  const planId = idOf(membership?.membershipPlanId);
  const plan = planId ? await req.models.MembershipPlan.findById(planId).lean() : null;
  const trainer = trainerId
    ? await req.models.Trainer.findById(trainerId).select('name').lean()
    : null;

  let bill = null;
  let pdf = null;
  let filePath = null;
  const paymentId = req.billDelivery?.paymentId;
  if (paymentId) {
    const payment = await req.models.MembershipPayment.findById(paymentId);
    if (payment) {
      const prepared = await ensureBillFile(req.models, payment, req.gym);
      bill = prepared.bill;
      pdf = prepared.pdf;
      filePath = prepared.filePath;
      bill.billUrl = billPublicUrl(req, prepared.payment.billToken);
    }
  }

  return {
    gymName: req.gym?.name || 'Endurance Fitness Club',
    memberName: member.name,
    memberCode: member.memberCode,
    memberEmail: member.email || '',
    memberPhone: member.phone || '',
    branchName: branch?.name || '',
    planName: plan?.name || 'Membership',
    startDate: membership?.startDate || member.joiningDate,
    expiryDate: membership?.expiryDate || member.expiryDate,
    trainerName: trainer?.name || '',
    bill,
    pdf,
    filePath,
  };
};

const welcomeLines = (ctx) => {
  const lines = [
    `Dear ${ctx.memberName},`,
    '',
    `Welcome to ${ctx.gymName}. We are delighted to have you with us, and your membership is now active.`,
    '',
    'Your membership details',
    `Member ID: ${ctx.memberCode}`,
    `Plan: ${ctx.planName}`,
    `Valid from: ${formatDate(ctx.startDate)}`,
    `Valid till: ${formatDate(ctx.expiryDate)}`,
    `Branch: ${ctx.branchName || 'Main branch'}`,
    `Trainer: ${ctx.trainerName || 'Will be assigned shortly'}`,
  ];

  if (ctx.bill) {
    lines.push(
      '',
      'Payment received',
      `Amount: ${money(ctx.bill.amount)}`,
      `Paid by: ${ctx.bill.method === 'online' ? 'Online' : 'Cash'}`,
      ctx.bill.reference ? `Reference: ${ctx.bill.reference}` : null,
      `Bill number: ${ctx.bill.billNumber}`,
      '',
      'Your membership bill PDF is attached to this email. Please keep it for your records.',
      `You can also download it here: ${ctx.bill.billUrl}`
    );
  }

  lines.push(
    '',
    'If you need any help with your membership, training, or schedule, please reply to this message or speak with our team at the gym.',
    '',
    'We look forward to supporting your fitness journey.',
    '',
    'Warm regards,',
    ctx.gymName,
    'Endurance Fitness Club'
  );

  return lines.filter((line) => line !== null);
};

const welcomeText = (ctx) => welcomeLines(ctx).join('\n');

const welcomeWhatsAppText = (ctx) =>
  [
    `Hello ${ctx.memberName},`,
    '',
    `Welcome to ${ctx.gymName}. We are glad to have you as a member, and your membership is now active.`,
    '',
    `Member ID: ${ctx.memberCode}`,
    `Plan: ${ctx.planName}`,
    `Valid till: ${formatDate(ctx.expiryDate)}`,
    `Branch: ${ctx.branchName || 'Main branch'}`,
    `Trainer: ${ctx.trainerName || 'Will be assigned shortly'}`,
    ctx.bill ? '' : null,
    ctx.bill ? `Payment received: ${money(ctx.bill.amount)} by ${ctx.bill.method === 'online' ? 'Online' : 'Cash'}` : null,
    ctx.bill ? `Bill number: ${ctx.bill.billNumber}` : null,
    ctx.bill ? '' : null,
    ctx.bill ? 'Your membership bill PDF is attached with this message.' : null,
    ctx.bill ? `Bill PDF: ${ctx.bill.billUrl}` : null,
    '',
    'If you need any assistance, just reply to this message. We look forward to seeing you at the gym.',
    '',
    'Warm regards,',
    ctx.gymName,
  ]
    .filter((line) => line !== null)
    .join('\n');

const welcomeHtml = (ctx) => {
  const rows = [
    ['Member ID', ctx.memberCode],
    ['Plan', ctx.planName],
    ['Valid from', formatDate(ctx.startDate)],
    ['Valid till', formatDate(ctx.expiryDate)],
    ['Branch', ctx.branchName || 'Main branch'],
    ['Trainer', ctx.trainerName || 'Will be assigned shortly'],
  ];
  if (ctx.bill) {
    rows.push(
      ['Amount paid', money(ctx.bill.amount)],
      ['Payment method', ctx.bill.method === 'online' ? 'Online' : 'Cash'],
      ['Bill number', ctx.bill.billNumber]
    );
  }

  const detailRows = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 0;color:#6b6256;width:42%;">${escapeHtml(label)}</td><td style="padding:8px 0;color:#171717;font-weight:600;">${escapeHtml(value)}</td></tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body style="margin:0;padding:24px;background:#f7f4ee;font-family:Arial,Helvetica,sans-serif;color:#1f1f1f;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #eadfca;border-radius:16px;overflow:hidden;">
    <div style="background:#0b0b0b;padding:22px 24px;">
      <p style="margin:0;color:#d4af37;font-size:12px;letter-spacing:1.4px;text-transform:uppercase;">Endurance Fitness Club</p>
      <h1 style="margin:8px 0 0;color:#ffffff;font-size:22px;">Welcome, ${escapeHtml(ctx.memberName)}</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 14px;line-height:1.6;">We are delighted to welcome you to <strong>${escapeHtml(ctx.gymName)}</strong>. Your membership is now active, and our team is here to support your training.</p>
      <table style="width:100%;border-collapse:collapse;margin:8px 0 18px;">${detailRows}</table>
      ${
        ctx.bill
          ? `<p style="margin:0 0 14px;line-height:1.6;">Your membership bill <strong>${escapeHtml(ctx.bill.billNumber)}</strong> is attached to this email as a PDF. You can also <a href="${escapeHtml(ctx.bill.billUrl)}" style="color:#8a6a16;">download the bill</a>.</p>`
          : ''
      }
      <p style="margin:0 0 14px;line-height:1.6;">If you have any questions about your plan, trainer, or schedule, simply reply to this email or speak with us at the gym.</p>
      <p style="margin:0;line-height:1.6;">Warm regards,<br/>${escapeHtml(ctx.gymName)}<br/>Endurance Fitness Club</p>
    </div>
  </div>
</body>
</html>`;
};

const sendWelcomeEmail = async (ctx) => {
  if (!ctx.memberEmail) return { sent: false, reason: 'no_email' };
  if (!isSmtpConfigured()) return { sent: false, reason: 'not_configured' };

  const attachments = [];
  if (ctx.pdf && ctx.bill?.billNumber) {
    attachments.push({
      filename: `${ctx.bill.billNumber}.pdf`,
      content: ctx.pdf,
      contentType: 'application/pdf',
    });
  }

  await sendMail({
    to: ctx.memberEmail,
    subject: sanitizeForEmail(`Welcome to ${ctx.gymName}, ${ctx.memberName}`),
    text: welcomeText(ctx),
    html: welcomeHtml(ctx),
    fromName: ctx.gymName,
    attachments,
  });
  return { sent: true };
};

const sendWelcomeWhatsApp = async (ctx) => {
  const message = welcomeWhatsAppText(ctx);
  const whatsappUrl = ctx.memberPhone ? buildWhatsAppUrl(ctx.memberPhone, message) : null;
  if (!ctx.memberPhone) {
    return { sent: false, reason: 'no_phone', whatsappUrl: null, message };
  }
  if (!isWhatsAppApiConfigured()) {
    return { sent: false, reason: 'open_whatsapp', whatsappUrl, message };
  }

  if (ctx.filePath && ctx.bill?.billNumber && fs.existsSync(ctx.filePath)) {
    const documentResult = await sendWhatsAppApiDocument({
      to: ctx.memberPhone,
      filePath: ctx.filePath,
      filename: `${ctx.bill.billNumber}.pdf`,
      caption: message,
    });
    if (documentResult.sent) {
      return { sent: true, reason: null, whatsappUrl, message };
    }
  }

  const textResult = await sendWhatsAppApiMessage({ to: ctx.memberPhone, message });
  return {
    sent: !!textResult.sent,
    reason: textResult.sent ? null : textResult.reason || 'whatsapp_api_failed',
    whatsappUrl,
    message,
  };
};

const sendAdmissionWelcome = async (req, member) => {
  const ctx = await loadWelcomeContext(req, member);

  let email = { sent: false, reason: 'not_attempted' };
  try {
    email = await sendWelcomeEmail(ctx);
  } catch (error) {
    email = { sent: false, reason: error.message };
  }

  let whatsapp = { sent: false, reason: 'not_attempted', whatsappUrl: null, message: '' };
  try {
    whatsapp = await sendWelcomeWhatsApp(ctx);
  } catch (error) {
    whatsapp = {
      sent: false,
      reason: error.message,
      whatsappUrl: ctx.memberPhone ? buildWhatsAppUrl(ctx.memberPhone, welcomeWhatsAppText(ctx)) : null,
      message: welcomeWhatsAppText(ctx),
    };
  }

  if (req.billDelivery?.paymentId) {
    await req.models.MembershipPayment.findByIdAndUpdate(req.billDelivery.paymentId, {
      billEmailSent: !!email.sent,
      billWhatsappSent: !!whatsapp.sent,
      billEmailError: email.sent ? '' : email.reason || '',
      billWhatsappError: whatsapp.sent ? '' : whatsapp.reason || '',
    });
  }

  return {
    memberName: ctx.memberName,
    memberEmail: ctx.memberEmail,
    memberPhone: ctx.memberPhone,
    emailSent: !!email.sent,
    emailReason: email.sent ? null : email.reason,
    whatsappSent: !!whatsapp.sent,
    whatsappReason: whatsapp.sent ? null : whatsapp.reason,
    whatsappUrl: whatsapp.whatsappUrl,
    whatsappMessage: whatsapp.message,
    bill: ctx.bill
      ? {
          paymentId: req.billDelivery?.paymentId || null,
          billNumber: ctx.bill.billNumber,
          billUrl: ctx.bill.billUrl,
          amount: ctx.bill.amount,
          method: ctx.bill.method,
          memberName: ctx.memberName,
          memberEmail: ctx.memberEmail,
          memberPhone: ctx.memberPhone,
          trainerName: ctx.trainerName,
          emailSent: !!email.sent,
          emailReason: email.sent ? null : email.reason,
          whatsappSent: !!whatsapp.sent,
          whatsappReason: whatsapp.sent ? null : whatsapp.reason,
          whatsappUrl: whatsapp.whatsappUrl,
          whatsappMessage: whatsapp.message,
        }
      : req.billDelivery || null,
  };
};

const safeSendAdmissionWelcome = async (req, member) => {
  try {
    return await sendAdmissionWelcome(req, member);
  } catch (error) {
    console.error('Admission welcome failed:', error.message);
    return {
      memberName: member?.name || '',
      error: error.message || 'Could not send welcome message',
      bill: req.billDelivery || null,
    };
  }
};

module.exports = {
  sendAdmissionWelcome,
  safeSendAdmissionWelcome,
  welcomeWhatsAppText,
};
