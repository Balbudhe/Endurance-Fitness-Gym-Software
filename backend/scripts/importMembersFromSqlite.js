/**
 * Import Students, photos, memberships, and matching payments
 * from ../database (1).db into Endurance Fitness Club.
 * Existing website members are kept. Staff logins from the old file are not imported
 * because those accounts have usernames and no email addresses.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { connectPlatform, disconnectPlatform } = require('../config/platformDatabase');
const { getGymConnection, closeAllGymConnections } = require('../config/databaseManager');
const { registerGymModels } = require('../models/gym');
const Gym = require('../models/platform/Gym');
const { runWithGym } = require('../utils/gymContext');
const { ensureDir, uploadRoot, toPublicPath } = require('../config/cloudStorage');
const { parseYmdIst } = require('../utils/dates');
const { computeMembershipStatus } = require('../services/membershipService');

const sqlitePath = path.resolve(__dirname, '../../database (1).db');
const GYM_SLUG = 'endurance-fitness-club';

const digitsOnly = (value) => String(value || '').replace(/\D/g, '');

const normalizePhone = (phone) => {
  let d = digitsOnly(phone);
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
};

const isSaneDate = (d) => {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return false;
  const y = d.getUTCFullYear();
  return y >= 1900 && y <= 2100;
};

const parseDate = (value) => {
  if (value == null || value === '') return null;
  if (value instanceof Date) return isSaneDate(value) ? value : null;
  if (typeof value === 'number' || (typeof value === 'bigint')) {
    const d = new Date(Number(value));
    return isSaneDate(d) ? d : null;
  }
  const raw = String(value).trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const d = parseYmdIst(raw);
    return isSaneDate(d) ? d : null;
  }
  if (/^\d{11,}$/.test(raw)) {
    const d = new Date(Number(raw));
    return isSaneDate(d) ? d : null;
  }
  const d = new Date(raw);
  return isSaneDate(d) ? d : null;
};

const healthIssueValue = (raw) => {
  const v = String(raw || '').trim();
  if (!v) return 'None';
  if (/^(no|n|nil|none|no issues|n1)$/i.test(v)) return 'None';
  return v;
};

const monthsValue = (raw) => {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 24) return 1;
  return Math.round(n);
};

const addMonths = (date, months) => {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
};

const photoBuffer = (photo) => {
  if (!photo) return null;
  if (Buffer.isBuffer(photo)) return photo;
  if (photo instanceof Uint8Array) return Buffer.from(photo);
  if (typeof photo === 'string') return Buffer.from(photo, 'utf8');
  return null;
};

const savePhoto = (photo, gymId, memberCode) => {
  const rawBuf = photoBuffer(photo);
  if (!rawBuf || rawBuf.length < 32) return null;
  const raw = rawBuf.toString('utf8');
  const match = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
  let ext = '.jpg';
  let buffer;
  if (match) {
    const mime = match[1].toLowerCase();
    if (mime.includes('png')) ext = '.png';
    else if (mime.includes('webp')) ext = '.webp';
    else if (mime.includes('gif')) ext = '.gif';
    buffer = Buffer.from(match[2], 'base64');
  } else if (rawBuf[0] === 0x89 && rawBuf[1] === 0x50) {
    ext = '.png';
    buffer = rawBuf;
  } else if (rawBuf[0] === 0xff && rawBuf[1] === 0xd8) {
    ext = '.jpg';
    buffer = rawBuf;
  } else {
    return null;
  }
  if (!buffer || buffer.length < 32) return null;

  const folder = 'members';
  const dir = path.join(uploadRoot(), folder);
  ensureDir(dir);
  const safeCode = String(memberCode).replace(/[^a-zA-Z0-9_-]/g, '') || 'member';
  const filename = `${gymId}-${safeCode}-${Date.now()}${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return toPublicPath(folder, filename);
};

const buildRemarks = (row) => {
  const parts = [];
  if (row.bloodGroup) parts.push(`Blood group: ${String(row.bloodGroup).trim()}`);
  if (row.age != null && row.age !== '') parts.push(`Age: ${row.age}`);
  if (row.registrationID) parts.push(`Legacy ID: ${row.registrationID}`);
  return parts.length ? parts.join(' | ') : '';
};

const ensurePlan = async (MembershipPlan, months, cache) => {
  if (cache.has(months)) return cache.get(months);
  const plans = await MembershipPlan.find({ status: 'active' });
  let plan = null;
  if (months === 1) plan = plans.find((p) => p.durationValue === 1 && /month/i.test(p.durationUnit));
  else if (months === 3) plan = plans.find((p) => p.durationValue === 3 && /month/i.test(p.durationUnit));
  else plan = plans.find((p) => Number(p.durationValue) === months && /month/i.test(p.durationUnit));
  if (!plan) {
    const price = months === 1 ? 600 : months === 3 ? 1500 : months * 600;
    plan = await MembershipPlan.create({
      name: months === 1 ? 'Monthly' : `${months} Months`,
      durationValue: months,
      durationUnit: 'month',
      price,
      description: `${months} month access`,
      status: 'active',
    });
  }
  cache.set(months, plan);
  return plan;
};

async function main() {
  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite file not found: ${sqlitePath}`);
  }

  await connectPlatform();
  const gym = await Gym().findOne({ slug: GYM_SLUG, status: 'active' });
  if (!gym) throw new Error('Endurance Fitness Club was not found');

  await runWithGym(gym._id, () => importIntoGym(gym));
}

async function importIntoGym(gym) {
  const connection = await getGymConnection();
  const models = registerGymModels(connection);
  let branch = await models.Branch.findOne({}).sort({ createdAt: 1 });
  if (!branch) throw new Error('No branch found for Endurance Fitness Club');
  if (branch.status !== 'active') {
    branch.status = 'active';
    await branch.save();
    console.log(`Activated branch ${branch.name}`);
  }

  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
  const rows = sqlite
    .prepare(
      `SELECT registrationID, name, phoneno, age, height, amount, weight, admissionDate,
              months, healthIssues, status, photo, renewalDate, lastPaid, DOB, bloodGroup
       FROM Students
       ORDER BY name ASC`
    )
    .all();
  const users = sqlite.prepare('SELECT UID, Username FROM Users').all();
  const userNames = new Map(users.map((u) => [String(u.UID), String(u.Username || '').trim() || 'Staff']));
  const transactions = sqlite
    .prepare(
      `SELECT TransactionID, RegistrationID, Amount, Months, UserID, createdAt
       FROM Transactions
       ORDER BY createdAt ASC`
    )
    .all();

  const existing = await models.Member.find({}).select('name phone memberCode membershipId');
  const codes = new Set(existing.map((m) => String(m.memberCode)));
  const memberByCode = new Map();
  for (const member of existing) memberByCode.set(String(member.memberCode), member);

  console.log(`Importing into gym="${gym.name}" branch="${branch.name}"`);
  console.log(`SQLite Students: ${rows.length}; existing members: ${existing.length}`);

  const planCache = new Map();
  let inserted = 0;
  let skippedDup = 0;
  let skippedInvalid = 0;
  let photoSaved = 0;
  let errors = 0;

  for (const row of rows) {
    const name = String(row.name || '').trim();
    const registrationID = String(row.registrationID || '').trim();
    let phone = normalizePhone(row.phoneno);
    if (!phone) phone = `LEGACY-${registrationID || inserted + 1}`;
    if (!name || !registrationID) {
      skippedInvalid += 1;
      continue;
    }

    if (codes.has(registrationID)) {
      skippedDup += 1;
      const existingMember = await models.Member.findOne({ memberCode: registrationID });
      if (existingMember) memberByCode.set(registrationID, existingMember);
      continue;
    }

    const months = monthsValue(row.months);
    const lastPaid = parseDate(row.lastPaid);
    const joiningDate = parseDate(row.admissionDate) || lastPaid || parseDate(row.renewalDate) || new Date();
    const expiryDate = parseDate(row.renewalDate) || addMonths(lastPaid || joiningDate, months);
    const dateOfBirth = parseDate(row.DOB);
    const memberCode = registrationID;

    let profilePhoto = null;
    try {
      profilePhoto = savePhoto(row.photo, gym._id, memberCode);
      if (profilePhoto) photoSaved += 1;
    } catch (err) {
      console.warn(`Photo save failed for ${registrationID}:`, err.message);
    }

    const status = computeMembershipStatus(expiryDate);
    const plan = await ensurePlan(models.MembershipPlan, months, planCache);

    try {
      const member = await models.Member.create({
        memberCode,
        branchId: branch._id,
        name,
        phone,
        email: null,
        dateOfBirth,
        gender: '',
        address: '',
        emergencyContact: '',
        profilePhoto,
        joiningDate,
        expiryDate,
        status,
        height: row.height != null && row.height !== '' ? String(row.height) : '',
        weight: row.weight != null && row.weight !== '' ? String(row.weight) : '',
        fitnessGoal: '',
        healthIssue: healthIssueValue(row.healthIssues),
        remarks: buildRemarks(row),
        reminderLog: [],
      });

      const membership = await models.Membership.create({
        memberId: member._id,
        branchId: branch._id,
        membershipPlanId: plan._id,
        startDate: lastPaid || joiningDate,
        expiryDate,
        status: status === 'expired' ? 'expired' : 'active',
      });
      member.membershipId = membership._id;
      await member.save();

      codes.add(memberCode);
      memberByCode.set(registrationID, member);
      inserted += 1;
      if (inserted % 50 === 0) console.log(`… members inserted ${inserted}/${rows.length}`);
    } catch (err) {
      errors += 1;
      console.error(`Failed ${registrationID}:`, err.message);
    }
  }

  const existingPayments = await models.MembershipPayment.find({
    billNumber: { $regex: '^LEGACY-' },
  }).select('billNumber');
  const importedBills = new Set(existingPayments.map((p) => p.billNumber));

  let paymentsInserted = 0;
  let paymentsSkipped = 0;
  let paymentsOrphan = 0;
  let paymentErrors = 0;

  for (const tx of transactions) {
    const registrationID = String(tx.RegistrationID || '').trim();
    const member = memberByCode.get(registrationID);
    if (!member) {
      paymentsOrphan += 1;
      continue;
    }
    const billNumber = `LEGACY-${tx.TransactionID}`;
    if (importedBills.has(billNumber)) {
      paymentsSkipped += 1;
      continue;
    }
    const amount = Number(tx.Amount);
    const paidAt = parseDate(tx.createdAt) || new Date();
    const collector = userNames.get(String(tx.UserID)) || 'Staff';
    try {
      await models.MembershipPayment.create({
        memberId: member._id,
        membershipId: member.membershipId || null,
        branchId: branch._id,
        method: 'cash',
        amount: Number.isFinite(amount) ? Math.max(0, amount) : 0,
        reference: String(tx.TransactionID),
        notes: `Imported payment. Collected by ${collector}. Plan months: ${tx.Months || 1}`,
        paidAt,
        recordedByRole: 'OWNER',
        billNumber,
        memberSnapshot: {
          name: member.name,
          memberCode: member.memberCode,
          phone: member.phone,
          planName: `${monthsValue(tx.Months)} month`,
        },
      });
      importedBills.add(billNumber);
      paymentsInserted += 1;
      if (paymentsInserted % 500 === 0) console.log(`… payments inserted ${paymentsInserted}`);
    } catch (err) {
      paymentErrors += 1;
      console.error(`Payment ${tx.TransactionID} failed:`, err.message);
    }
  }

  sqlite.close();
  const memberCount = await models.Member.countDocuments();
  const paymentCount = await models.MembershipPayment.countDocuments();
  console.log('\nDone');
  console.log({
    inserted,
    skippedDup,
    skippedInvalid,
    photoSaved,
    errors,
    totalSourceMembers: rows.length,
    paymentsInserted,
    paymentsSkipped,
    paymentsOrphan,
    paymentErrors,
    memberCount,
    paymentCount,
  });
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
