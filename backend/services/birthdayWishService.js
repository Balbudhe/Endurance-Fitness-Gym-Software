const { ymdIst, parseYmdIst } = require('../utils/dates');
const { isSmtpConfigured, sendMail, sanitizeForEmail } = require('./emailService');

const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const isLeapYear = (year) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const birthdayMatchesToday = (dateOfBirth, todayYmd = ymdIst()) => {
  if (!dateOfBirth || !todayYmd) return false;
  const dobKey = ymdIst(new Date(dateOfBirth));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobKey)) return false;
  const [, month, day] = dobKey.split('-');
  const [year, todayMonth, todayDay] = todayYmd.split('-');
  if (month === todayMonth && day === todayDay) return true;
  return !isLeapYear(Number(year)) && month === '02' && day === '29' && todayMonth === '02' && todayDay === '28';
};

const alreadyWished = (member, year) =>
  (member.birthdayWishLog || []).some((entry) => Number(entry.year) === Number(year) && entry.emailSent);

const observedBirthday = (year, month, day) => {
  if (month === '02' && day === '29' && !isLeapYear(Number(year))) return `${year}-02-28`;
  return `${year}-${month}-${day}`;
};

const nextBirthdayInfo = (dateOfBirth, todayYmd = ymdIst()) => {
  if (!dateOfBirth || !todayYmd) return null;
  const dobKey = ymdIst(new Date(dateOfBirth));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobKey)) return null;
  const [, month, day] = dobKey.split('-');
  const year = Number(todayYmd.slice(0, 4));
  let nextBirthday = observedBirthday(year, month, day);
  if (nextBirthday < todayYmd) nextBirthday = observedBirthday(year + 1, month, day);
  const start = parseYmdIst(todayYmd);
  const next = parseYmdIst(nextBirthday);
  if (!start || !next) return null;
  const daysUntil = Math.round((next.getTime() - start.getTime()) / 86400000);
  return {
    nextBirthday,
    daysUntil,
    isToday: daysUntil === 0,
    wishYear: Number(nextBirthday.slice(0, 4)),
  };
};

const birthdayWishStatus = (member, wishYear) => {
  const sent = alreadyWished(member, wishYear);
  return {
    wishSent: sent,
    wishStatus: sent ? 'sent' : 'not_sent',
  };
};

const buildBirthdayWish = ({ memberName, gymName }) => {
  const name = memberName || 'Member';
  const gym = gymName || 'Endurance Fitness Club';
  const subject = sanitizeForEmail(`Happy Birthday, ${name}`);
  const text = [
    `Dear ${name},`,
    '',
    `On behalf of everyone at ${gym}, we wish you a very happy birthday.`,
    '',
    'May this year bring you good health, steady progress, and many rewarding training days. We are grateful to have you as a member, and we look forward to supporting your fitness journey.',
    '',
    'Warm regards,',
    gym,
    'Endurance Fitness Club',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body style="margin:0;padding:24px;background:#f7f4ee;font-family:Arial,Helvetica,sans-serif;color:#1f1f1f;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #eadfca;border-radius:16px;overflow:hidden;">
    <div style="background:#0b0b0b;padding:22px 24px;">
      <p style="margin:0;color:#d4af37;font-size:12px;letter-spacing:1.4px;text-transform:uppercase;">Endurance Fitness Club</p>
      <h1 style="margin:8px 0 0;color:#ffffff;font-size:22px;">Happy Birthday, ${escapeHtml(name)}</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 14px;line-height:1.6;">Dear ${escapeHtml(name)},</p>
      <p style="margin:0 0 14px;line-height:1.6;">On behalf of everyone at <strong>${escapeHtml(gym)}</strong>, we wish you a very happy birthday.</p>
      <p style="margin:0 0 14px;line-height:1.6;">May this year bring you good health, steady progress, and many rewarding training days. We are grateful to have you as a member, and we look forward to supporting your fitness journey.</p>
      <p style="margin:0;line-height:1.6;">Warm regards,<br/>${escapeHtml(gym)}<br/>Endurance Fitness Club</p>
    </div>
  </div>
</body>
</html>`;

  return { subject, text, html };
};

const sendBirthdayWish = async ({ member, gymName }) => {
  if (!member?.email) return { sent: false, reason: 'no_email' };
  if (!isSmtpConfigured()) return { sent: false, reason: 'not_configured' };

  const content = buildBirthdayWish({ memberName: member.name, gymName });
  await sendMail({
    to: member.email,
    subject: content.subject,
    text: content.text,
    html: content.html,
    fromName: gymName,
  });
  return { sent: true, to: member.email };
};

const processMemberBirthday = async ({ member, gymName, todayYmd = ymdIst() }) => {
  if (!member || member.status === 'inactive') return { skipped: true, reason: 'inactive' };
  if (!birthdayMatchesToday(member.dateOfBirth, todayYmd)) return { skipped: true, reason: 'not_today' };
  const year = Number(todayYmd.slice(0, 4));
  if (alreadyWished(member, year)) return { skipped: true, reason: 'already_sent' };
  if (!member.email) return { skipped: true, reason: 'no_email' };

  const result = await sendBirthdayWish({ member, gymName });
  if (!result.sent) return { skipped: true, reason: result.reason || 'send_failed' };

  member.birthdayWishLog = member.birthdayWishLog || [];
  member.birthdayWishLog.push({ year, sentAt: new Date(), emailSent: true });
  await member.save();
  return { skipped: false, sent: true, to: member.email };
};

module.exports = {
  birthdayMatchesToday,
  nextBirthdayInfo,
  birthdayWishStatus,
  buildBirthdayWish,
  sendBirthdayWish,
  processMemberBirthday,
};
