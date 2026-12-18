const nodemailer = require('nodemailer');

const isSmtpConfigured = () =>
  Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const createTransport = () => {
  if (!isSmtpConfigured()) {
    const error = new Error(
      'Email is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM in .env'
    );
    error.status = 503;
    throw error;
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false') === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
};

const sendMail = async ({ to, subject, html, text }) => {
  const transporter = createTransport();
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  await transporter.sendMail({ from, to, subject, html, text });
};

const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const sendPasswordResetEmail = async ({ to, name, resetUrl }) => {
  const subject = 'Reset your Gym Management password';
  const safeName = escapeHtml(name || 'there');
  const safeUrl = escapeHtml(resetUrl);
  const text = `Hi ${name || 'there'},\n\nReset your password using this link (valid for 1 hour):\n${resetUrl}\n\nIf you did not request this, ignore this email.`;
  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #0f172a; max-width: 560px;">
      <p>Hi ${safeName},</p>
      <p>We received a request to reset your Gym Management password.</p>
      <p style="margin: 24px 0;">
        <a href="${safeUrl}" style="display:inline-block;background:#0f172a;color:#ffffff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:600;">
          Reset password
        </a>
      </p>
      <p>If the button does not open, copy and paste this link into your browser:</p>
      <p style="word-break:break-all;"><a href="${safeUrl}" style="color:#0f172a;">${safeUrl}</a></p>
      <p>This link expires in 1 hour. If you did not request a reset, you can ignore this email.</p>
    </div>
  `;
  await sendMail({ to, subject, html, text });
};

const sendOwnerAlertEmail = async ({ to, subject, html, text }) => {
  if (!to) return;
  if (!isSmtpConfigured()) {
    console.warn(`Owner alert skipped (SMTP not configured): ${subject}`);
    return;
  }
  await sendMail({ to, subject, html, text });
};

const sendMembershipReminderEmail = async ({ to, subject, html, text }) => {
  if (!to) return { sent: false, reason: 'no_email' };
  if (!isSmtpConfigured()) {
    console.warn(`Membership reminder email skipped (SMTP not configured): ${subject}`);
    return { sent: false, reason: 'not_configured' };
  }
  await sendMail({ to, subject, html, text });
  console.log(`Membership reminder email accepted by SMTP for ${to}: ${subject}`);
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
};
