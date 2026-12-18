/**
 * Import Students from ../../database.db into MongoDB members.
 * Skip only when BOTH name and phone already exist (case-insensitive name, digit phone).
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { connectPlatform, disconnectPlatform } = require('../config/platformDatabase');
const { getGymConnection, closeAllGymConnections } = require('../config/databaseManager');
const { registerGymModels } = require('../models/gym');
const Gym = require('../models/platform/Gym');
const { runWithGym } = require('../utils/gymContext');
const { ensureDir, uploadRoot, toPublicPath } = require('../config/cloudStorage');
const sqlitePath = path.resolve(__dirname, '../../database.db');

const digitsOnly = (value) => String(value || '').replace(/\D/g, '');

const normalizePhone = (phone) => {
  let d = digitsOnly(phone);
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
};

const normalizeName = (name) =>
  String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const dupKey = (name, phone) => `${normalizeName(name)}|${normalizePhone(phone)}`;

const isSaneDate = (d) => {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return false;
  const y = d.getUTCFullYear();
  // Reject absurd legacy values (e.g. year 19199) that Prisma cannot store.
  return y >= 1900 && y <= 2100;
};

const parseDate = (value) => {
  if (value == null || value === '') return null;
  let d = null;
  if (value instanceof Date) d = value;
  else if (typeof value === 'number') d = new Date(value);
  else {
    const raw = String(value).trim();
    if (/^\d+$/.test(raw)) d = new Date(Number(raw));
    else if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) d = new Date(`${raw}T00:00:00.000Z`);
    else d = new Date(raw);
  }
  return isSaneDate(d) ? d : null;
};

const pad = (n, size = 4) => String(n).padStart(size, '0');

const healthIssueValue = (raw) => {
  const v = String(raw || '').trim();
  if (!v) return 'None';
  return v;
};

const memberStatusFor = (expiryDate) => {
  if (!expiryDate) return 'active';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expiry = new Date(expiryDate);
  expiry.setHours(0, 0, 0, 0);
  return expiry < today ? 'expired' : 'active';
};

const savePhoto = (photo, gymId, memberCode) => {
  if (!photo) return null;
  const raw = typeof photo === 'string' ? photo : Buffer.isBuffer(photo) ? photo.toString('utf8') : String(photo);
  const match = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
  let ext = '.jpg';
  let buffer;
  if (match) {
    const mime = match[1].toLowerCase();
    if (mime.includes('png')) ext = '.png';
    else if (mime.includes('webp')) ext = '.webp';
    else if (mime.includes('gif')) ext = '.gif';
    else if (mime.includes('jpeg') || mime.includes('jpg')) ext = '.jpg';
    buffer = Buffer.from(match[2], 'base64');
  } else if (/^[A-Za-z0-9+/=\s]+$/.test(raw.slice(0, 200)) && raw.length > 200) {
    buffer = Buffer.from(raw, 'base64');
  } else {
    return null;
  }
  if (!buffer || buffer.length < 32) return null;

  const folder = 'members';
  const dir = path.join(uploadRoot(), folder);
  ensureDir(dir);
  const filename = `${gymId}-${memberCode.replace(/[^a-zA-Z0-9_-]/g, '')}-${Date.now()}${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return toPublicPath(folder, filename);
};

const pickPlan = (plans, months) => {
  const m = Number(months) || 1;
  if (m >= 12) return plans.find((p) => /year/i.test(p.name)) || plans[0];
  if (m >= 3) return plans.find((p) => /quarter/i.test(p.name)) || plans[0];
  return plans.find((p) => /month/i.test(p.name)) || plans[0];
};

const buildRemarks = (row) => {
  const parts = [];
  if (row.bloodGroup) parts.push(`Blood group: ${String(row.bloodGroup).trim()}`);
  if (row.age != null) parts.push(`Age (source): ${row.age}`);
  if (row.months != null) parts.push(`Plan months (source): ${row.months}`);
  if (row.amount != null) parts.push(`Amount (source): ${row.amount}`);
  if (row.lastPaid != null) {
    const lp = parseDate(row.lastPaid);
    if (lp) parts.push(`Last paid (source): ${lp.toISOString().slice(0, 10)}`);
  }
  if (row.registrationID) parts.push(`Legacy ID: ${row.registrationID}`);
  return parts.length ? parts.join(' | ') : null;
};

async function main() {
  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite file not found: ${sqlitePath}`);
  }

  await connectPlatform();
  const gym = await Gym().findOne({ status: 'active' }).sort({ createdAt: 1 });
  if (!gym) throw new Error('No active gym found in MongoDB');

  await runWithGym(gym._id, () => importIntoGym(gym));
}

async function importIntoGym(gym) {
  const connection = await getGymConnection(gym._id);
  const models = registerGymModels(connection);
  const branch = await models.Branch.findOne({ status: 'active' }).sort({ createdAt: 1 });
  if (!branch) throw new Error('No active branch found for gym');
  const membershipPlans = await models.MembershipPlan.find({ status: 'active' }).sort({ price: 1 });

  console.log(`Importing into gym="${gym.name}" branch="${branch.name}" (${branch.branchCode})`);

  const existing = await models.Member.find({}).select('name phone memberCode');
  const seen = new Set(existing.map((m) => dupKey(m.name, m.phone)));
  let nextCode = existing.length + 1;

  const sqlite = new Database(sqlitePath, { readonly: true, fileMustExist: true });
  const rows = sqlite
    .prepare(
      `SELECT registrationID, name, phoneno, age, height, amount, weight, admissionDate,
              months, healthIssues, status, photo, renewalDate, lastPaid, DOB, bloodGroup
       FROM Students
       ORDER BY admissionDate ASC, name ASC`
    )
    .all();

  console.log(`SQLite Students: ${rows.length}; existing members: ${existing.length}`);

  let inserted = 0;
  let skippedDup = 0;
  let skippedInvalid = 0;
  let photoSaved = 0;
  let errors = 0;

  for (const row of rows) {
    const name = String(row.name || '').trim();
    const phone = normalizePhone(row.phoneno);
    if (!name || !phone) {
      skippedInvalid += 1;
      continue;
    }

    const key = dupKey(name, phone);
    if (seen.has(key)) {
      skippedDup += 1;
      continue;
    }

    const joiningDate = parseDate(row.admissionDate) || new Date();
    const expiryDate = parseDate(row.renewalDate) || joiningDate;
    const dateOfBirth = parseDate(row.DOB);
    const memberCode = `MEM-${pad(nextCode)}`;
    nextCode += 1;

    let profilePhoto = null;
    try {
      profilePhoto = savePhoto(row.photo, gym._id, memberCode);
      if (profilePhoto) photoSaved += 1;
    } catch (err) {
      console.warn(`Photo save failed for ${name}:`, err.message);
    }

    const status = memberStatusFor(expiryDate);
    const plan = pickPlan(membershipPlans, row.months);

    try {
      const member = await models.Member.create({
        memberCode,
        branchId: branch._id,
        name,
        phone,
        email: null,
        dateOfBirth,
        gender: '',
        address: null,
        emergencyContact: null,
        profilePhoto,
        joiningDate,
        expiryDate,
        status,
        height: row.height != null && row.height !== '' ? String(row.height) : null,
        weight: row.weight != null && row.weight !== '' ? String(row.weight) : null,
        fitnessGoal: null,
        healthIssue: healthIssueValue(row.healthIssues),
        remarks: buildRemarks(row),
        reminderLog: [],
      });

      if (plan) {
        const membership = await models.Membership.create({
          memberId: member._id,
          branchId: branch._id,
          membershipPlanId: plan._id,
          startDate: joiningDate,
          expiryDate,
          status: status === 'expired' ? 'expired' : 'active',
        });
        member.membershipId = membership._id;
        await member.save();
      }

      seen.add(key);
      inserted += 1;
      if (inserted % 50 === 0) {
        console.log(`… inserted ${inserted}/${rows.length}`);
      }
    } catch (err) {
      errors += 1;
      console.error(`Failed ${name} (${phone}):`, err.message);
    }
  }

  sqlite.close();
  console.log('\nDone');
  console.log({ inserted, skippedDup, skippedInvalid, photoSaved, errors, totalSource: rows.length });
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeAllGymConnections();
    await disconnectPlatform();
  });
