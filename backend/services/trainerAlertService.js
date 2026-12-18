const { sendOwnerAlertEmail } = require('./emailService');
const { safeSendSms, isSmsConfigured } = require('./smsService');
const { isTextbeeConfigured, safeSendTextbeeSms } = require('./textbeeService');
const { locationLabel, mapsUrl, GEOFENCE_METERS } = require('../utils/geoLocation');

const formatWhen = (value) =>
  value
    ? new Date(value).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

const ownerEmail = (gym) => gym?.email || '';
const ownerPhone = (gym) => String(gym?.phone || '').trim();

const sendOwnerSms = async ({ gym, message }) => {
  const to = ownerPhone(gym);
  if (!to) {
    console.warn('Owner SMS skipped: gym phone is not set');
    return false;
  }
  if (isTextbeeConfigured()) {
    const result = await safeSendTextbeeSms({ to, message });
    return Boolean(result?.sent);
  }
  if (isSmsConfigured()) {
    return safeSendSms({ to, message });
  }
  console.warn('Owner SMS skipped: TextBee / SMS provider is not configured');
  return false;
};

const createOwnerNotification = async (models, payload) => {
  if (!models?.OwnerNotification) return null;
  try {
    return await models.OwnerNotification.create(payload);
  } catch (error) {
    console.error('Owner in-app notification failed:', error.message);
    return null;
  }
};

const notifyTrainerLeftGym = async ({
  gym,
  models,
  trainer,
  attendance,
  branch,
  currentLocation,
  distance,
  geofenceMeters,
}) => {
  const name = trainer?.name || 'A trainer';
  const meters = distance != null ? `${Math.round(distance)} m` : 'an unknown distance';
  const radius = Number(geofenceMeters) > 0 ? Number(geofenceMeters) : GEOFENCE_METERS;
  const branchName = branch?.name || 'the branch';
  const branchPlace = locationLabel(branch?.location) || locationLabel(attendance.checkInLocation);
  const currentPlace = locationLabel(currentLocation);
  const subject = `Alert: ${name} left ${branchName} during shift`;
  const text = `${name} moved more than ${Math.round(radius)} m away from ${branchName}.\n\nCheck-in: ${formatWhen(attendance.checkInTime)}\nBranch location: ${branchPlace}\nCurrent location: ${currentPlace}\nDistance: ${meters}\nDetected at: ${formatWhen(new Date())}\n`;
  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #0f172a;">
      <p><strong>${name}</strong> moved more than <strong>${Math.round(radius)} m</strong> away from <strong>${branchName}</strong> during an open shift.</p>
      <p><strong>Check-in:</strong> ${formatWhen(attendance.checkInTime)}<br/>
      <strong>Branch location:</strong> ${branchPlace}<br/>
      ${mapsUrl(branch?.location || attendance.checkInLocation) ? `<a href="${mapsUrl(branch?.location || attendance.checkInLocation)}">View branch on map</a><br/>` : ''}
      <strong>Current location:</strong> ${currentPlace}<br/>
      ${mapsUrl(currentLocation) ? `<a href="${mapsUrl(currentLocation)}">View current location on map</a><br/>` : ''}
      <strong>Distance:</strong> ${meters}<br/>
      <strong>Detected at:</strong> ${formatWhen(new Date())}</p>
    </div>
  `;
  const sms = `${name} left ${branchName} (>${Math.round(radius)}m). Distance now: ${meters}. Location: ${currentPlace}. ${mapsUrl(currentLocation) || ''}`.trim();

  await Promise.all([
    createOwnerNotification(models, {
      type: 'trainer_left_branch',
      title: `${name} left ${branchName}`,
      message: `${name} is ${meters} from ${branchName} (limit ${Math.round(radius)} m). Current: ${currentPlace}`,
      trainerId: trainer?._id || null,
      branchId: branch?._id || attendance.branchId || null,
      attendanceId: attendance?._id || null,
      meta: {
        distance,
        geofenceMeters: radius,
        currentLocation,
        branchLocation: branch?.location || null,
      },
    }),
    sendOwnerAlertEmail({ to: ownerEmail(gym), subject, html, text }).catch((error) => {
      console.error('Owner leave-gym email failed:', error.message);
    }),
    sendOwnerSms({ gym, message: sms }),
  ]);
};

const notifyTrainerLoggedOutDuringShift = async ({ gym, models, trainer, attendance, reason }) => {
  const name = trainer?.name || 'A trainer';
  const subject = `Alert: ${name} logged out during shift`;
  const reasonLabel = reason === 'session-expired' ? 'session ended or expired' : 'logged out without checking out';
  const text = `${name} ${reasonLabel}.\n\nCheck-in: ${formatWhen(attendance.checkInTime)}\nCheck-in location: ${locationLabel(attendance.checkInLocation)}\nTime: ${formatWhen(new Date())}\n`;
  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #0f172a;">
      <p><strong>${name}</strong> ${reasonLabel} while still checked in.</p>
      <p><strong>Check-in:</strong> ${formatWhen(attendance.checkInTime)}<br/>
      <strong>Check-in location:</strong> ${locationLabel(attendance.checkInLocation)}<br/>
      ${mapsUrl(attendance.checkInLocation) ? `<a href="${mapsUrl(attendance.checkInLocation)}">View check-in on map</a><br/>` : ''}
      <strong>Time:</strong> ${formatWhen(new Date())}</p>
      <p>They have not checked out yet.</p>
    </div>
  `;
  const sms = `${name} ${reasonLabel} while still checked in (${formatWhen(new Date())}).`;

  await Promise.all([
    createOwnerNotification(models, {
      type: 'trainer_logout_shift',
      title: `${name} logged out during shift`,
      message: `${name} ${reasonLabel} while still checked in.`,
      trainerId: trainer?._id || null,
      branchId: attendance.branchId || null,
      attendanceId: attendance?._id || null,
      meta: { reason: reason || 'logged-out' },
    }),
    sendOwnerAlertEmail({ to: ownerEmail(gym), subject, html, text }).catch((error) => {
      console.error('Owner logout email failed:', error.message);
    }),
    sendOwnerSms({ gym, message: sms }),
  ]);
};

const safeNotify = async (fn) => {
  try {
    await fn();
  } catch (error) {
    console.error('Trainer owner alert failed:', error.message);
  }
};

module.exports = {
  notifyTrainerLeftGym,
  notifyTrainerLoggedOutDuringShift,
  safeNotify,
};
