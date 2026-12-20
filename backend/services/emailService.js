const nodemailer = require('nodemailer');

const isSmtpConfigured = () =>
  Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const smtpUser = () => String(process.env.SMTP_USER || '').trim();
const smtpFromAddress = () => smtpUser() || String(process.env.SMTP_FROM || '').trim();

let transporter = null;
let lastSentAt = 0;
const SEND_GAP_MS = Number(process.env.SMTP_SEND_GAP_MS || 1200);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getTransporter = () => {
  if (!isSmtpConfigured()) {
    const error = new Error(
      'Email is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM in .env'
    );
    error.status = 503;
    throw error;
  }

  if (!transporter) {
    const useGmail = /gmail\.com$/i.test(String(process.env.SMTP_HOST || ''));
    transporter = nodemailer.createTransport(
      useGmail
        ? {
            service: 'gmail',
            auth: {
              user: smtpUser(),
              pass: process.env.SMTP_PASS,
            },
          }
        : {
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT || 587),
            secure: String(process.env.SMTP_SECURE || 'false') === 'true',
            auth: {
              user: smtpUser(),
              pass: process.env.SMTP_PASS,
            },
          }
    );
  }

  return transporter;
};

const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const sanitizeForEmail = (value = '') =>
  String(value || '')
    .normalize('NFC')
    .replace(/\uFFFD/g, '')
    .replace(/[*_~`]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

const displayName = (fromName) =>
  String(fromName || process.env.SMTP_FROM_NAME || 'Gym')
    .replace(/[\r\n"<>@]/g, '')
    .trim()
    .slice(0, 60) || 'Gym';

const buildFromHeader = (fromName) => `${displayName(fromName)} <${smtpFromAddress()}>`;

const textToSimpleHtml = (text) => {
  const paragraphs = String(text || '')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p style="margin:0 0 14px;">${escapeHtml(block).replace(/\n/g, '<br/>')}</p>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
</head>
<body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#222222;">
  ${paragraphs}
</body>
</html>`;
};

const sendMail = async ({ to, subject, html, text, fromName, replyTo, attachments }) => {
  const mailer = getTransporter();
  const fromAddress = smtpFromAddress();
  const cleanSubject = sanitizeForEmail(subject).slice(0, 120) || 'Message from your gym';
  const cleanText = sanitizeForEmail(text || cleanSubject);
  const cleanHtml = html && !/role="presentation"/.test(html) ? html : textToSimpleHtml(cleanText);

  const gap = Date.now() - lastSentAt;
  if (lastSentAt && gap < SEND_GAP_MS) {
    await wait(SEND_GAP_MS - gap);
  }

  await mailer.sendMail({
    from: buildFromHeader(fromName),
    to,
    replyTo: replyTo || process.env.SMTP_REPLY_TO || fromAddress,
    subject: cleanSubject,
    text: cleanText,
    html: cleanHtml,
    textEncoding: 'base64',
    encoding: 'utf-8',
    attachments: Array.isArray(attachments) ? attachments : undefined,
  });

  lastSentAt = Date.now();
};

const sendPasswordResetEmail = async ({ to, name, resetUrl }) => {
  const subject = 'Reset your Gym Management password';
  const text = `Hi ${name || 'there'},\n\nReset your password using this link (valid for 1 hour):\n${resetUrl}\n\nIf you did not request this, ignore this email.`;
  await sendMail({
    to,
    subject,
    text,
    html: textToSimpleHtml(text),
    fromName: 'Gym Management',
  });
};

const sendOwnerAlertEmail = async ({ to, subject, html, text, fromName }) => {
  if (!to) return;
  if (!isSmtpConfigured()) {
    console.warn(`Owner alert skipped (SMTP not configured): ${subject}`);
    return;
  }
  await sendMail({
    to,
    subject,
    html: html || textToSimpleHtml(text || subject),
    text,
    fromName: fromName || process.env.SMTP_FROM_NAME || 'Gym',
  });
};

const sendMembershipReminderEmail = async ({ to, subject, text, fromName, gymName }) => {
  if (!to) return { sent: false, reason: 'no_email' };
  if (!isSmtpConfigured()) {
    console.warn(`Membership reminder email skipped (SMTP not configured): ${subject}`);
    return { sent: false, reason: 'not_configured' };
  }

  const brand = displayName(fromName || gymName);
  const cleanText = sanitizeForEmail(text);
  const cleanSubject = sanitizeForEmail(subject);

  await sendMail({
    to,
    subject: cleanSubject,
    text: cleanText,
    html: textToSimpleHtml(cleanText),
    fromName: brand,
  });
  console.log(`Membership reminder email accepted by SMTP for ${to}: ${cleanSubject}`);
  return { sent: true, to };
};

const safeSendMembershipReminderEmail = async (payload) => {
  try {
    return await sendMembershipReminderEmail(payload);
  } catch (error) {
    console.error('Membership reminder email failed:', error.message);
    return { sent: false, reason: error.message };
  }
};

module.exports = {
  isSmtpConfigured,
  sendMail,
  sendPasswordResetEmail,
  sendOwnerAlertEmail,
  sendMembershipReminderEmail,
  safeSendMembershipReminderEmail,
  sanitizeForEmail,
  textToSimpleHtml,
};
