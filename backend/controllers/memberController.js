const path = require('path');
const mongoose = require('mongoose');
const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, paginated } = require('../utils/pagination');
const { nextMemberCode } = require('../utils/codes');
const { startOfDay, endOfDay, addDays, parseYmdIst, ymdIst } = require('../utils/dates');
const { expiryFilter, calculateExpiry, computeMembershipStatus, displayMembershipStatus, daysExpired, daysUntilExpiry } = require('../services/membershipService');
const { toPublicPath, deleteStoredFile } = require('../config/cloudStorage');
const { createAdmissionReceipt } = require('../services/paymentService');
const { sendMembershipReminder } = require('../services/membershipReminderService');

const digitsOnly = (value) => String(value || '').replace(/\D/g, '');

const toLocalMobile = (phone) => {
  const digits = digitsOnly(phone);
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
};

const phoneMatchFilter = (phone) => {
  const local = toLocalMobile(phone);
  if (!local || local.length < 10) return null;
  const escaped = local.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { phone: new RegExp(`${escaped}$`) };
};

const findMemberByPhone = async (Member, phone, excludeId = null) => {
  const filter = phoneMatchFilter(phone);
  if (!filter) return null;
  if (excludeId) filter._id = { $ne: excludeId };
  return Member.findOne(filter).populate(populateMember).lean();
};

const findMemberByEmail = async (Member, email, excludeId = null) => {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return null;
  const filter = { email: normalized };
  if (excludeId) filter._id = { $ne: excludeId };
  return Member.findOne(filter).populate(populateMember).lean();
};

const assertUniqueContact = async (req, { phone, email, excludeId = null }) => {
  const [byPhone, byEmail] = await Promise.all([
    phone ? findMemberByPhone(req.models.Member, phone, excludeId) : null,
    email ? findMemberByEmail(req.models.Member, email, excludeId) : null,
  ]);

  if (byPhone || byEmail) {
    const same =
      byPhone && byEmail && String(byPhone._id) === String(byEmail._id) ? byPhone : null;
    const error = new Error(
      same
        ? `Member already exists (${same.memberCode} · ${same.name}). Do not add again.`
        : byPhone && byEmail
          ? `Phone belongs to ${byPhone.name} (${byPhone.memberCode}) and email belongs to ${byEmail.name} (${byEmail.memberCode}). Do not add again.`
          : byPhone
            ? `Mobile already used by ${byPhone.name} (${byPhone.memberCode}). Do not add again.`
            : `Email already used by ${byEmail.name} (${byEmail.memberCode}). Do not add again.`
    );
    error.status = 409;
    error.payload = { byPhone: byPhone || null, byEmail: byEmail || null };
    throw error;
  }
};

const populateMember = [
  { path: 'branchId', select: 'name branchCode city' },
  { path: 'createdByTrainerId', select: 'name branchId' },
  { path: 'assignedTrainerId', select: 'name branchId' },
  { path: 'membershipId', populate: { path: 'membershipPlanId', select: 'name durationValue durationUnit price' } },
];

const buildMemberQuery = (req) => {
  const q = { ...req.branchFilter };
  if (req.query.createdByTrainerId) q.createdByTrainerId = req.query.createdByTrainerId;
  if (req.query.assignedTrainerId) q.assignedTrainerId = req.query.assignedTrainerId;
  if (req.query.status === 'inactive') q.status = 'inactive';
  else if (req.query.status) {
    Object.assign(q, expiryFilter(req.query.status, req.query.expiringDays));
    q.status = q.status ? { ...q.status, $ne: 'inactive' } : { $ne: 'inactive' };
  }
  if (req.query.expiryOn && parseYmdIst(req.query.expiryOn)) {
    const ymd = String(req.query.expiryOn).slice(0, 10);
    const dayStart = new Date(`${ymd}T00:00:00`);
    q.expiryDate = { ...(q.expiryDate || {}), $gte: startOfDay(dayStart), $lte: endOfDay(dayStart) };
  }
  if (req.query.expiredSince) {
    const days = Number(req.query.expiredSince) || 0;
    const cutoff = startOfDay(addDays(new Date(), -days));
    q.expiryDate = { ...(q.expiryDate || {}), $lte: cutoff, $lt: startOfDay() };
  }
  if (req.query.from || req.query.to) {
    q.joiningDate = {};
    if (req.query.from) q.joiningDate.$gte = new Date(req.query.from);
    if (req.query.to) q.joiningDate.$lte = new Date(req.query.to);
  }
  if (req.query.search) {
    const regex = new RegExp(String(req.query.search).trim(), 'i');
    q.$or = [{ name: regex }, { phone: regex }, { email: regex }, { memberCode: regex }];
  }
  if (req.query.healthIssue) {
    if (req.query.healthIssue === 'has') {
      q.healthIssue = { $exists: true, $nin: ['', null] };
    } else if (req.query.healthIssue === 'none') {
      q.healthIssue = { $in: ['', null] };
    } else {
      q.healthIssue = new RegExp(String(req.query.healthIssue).trim(), 'i');
    }
  }
  return q;
};

const resolveAdmissionBranch = async (req) => {
  if (req.user.role === 'TRAINER') {
    return req.user.branchId;
  }
  const branchId = req.body.branchId || req.branchId;
  if (!branchId) {
    const error = new Error('Select a branch for this admission');
    error.status = 400;
    throw error;
  }
  const branch = await req.models.Branch.findById(branchId);
  if (!branch) {
    const error = new Error('Branch does not belong to this gym');
    error.status = 400;
    throw error;
  }
  return branch._id;
};

const assertSameBranchTrainer = async (req, trainerId, branchId) => {
  if (!trainerId) return null;
  const trainer = await req.models.Trainer.findById(trainerId);
  if (!trainer || String(trainer.branchId) !== String(branchId)) {
    const error = new Error('Assigned trainer must belong to the same branch');
    error.status = 400;
    throw error;
  }
  return trainer;
};

const createAdmission = async (req) => {
  const branchId = await resolveAdmissionBranch(req);
  const createdByTrainerId =
    req.user.role === 'TRAINER' ? req.user.trainerId : req.body.createdByTrainerId || null;

  if (createdByTrainerId) {
    await assertSameBranchTrainer(req, createdByTrainerId, branchId);
  }

  const assignedTrainerId = req.body.assignedTrainerId || createdByTrainerId || null;
  if (assignedTrainerId) {
    await assertSameBranchTrainer(req, assignedTrainerId, branchId);
  }

  if (
    !req.body.name ||
    !req.body.phone ||
    !req.body.membershipPlanId ||
    !req.body.startDate ||
    !req.body.healthIssue
  ) {
    const error = new Error('Name, phone, membership plan, start date and health issue are required');
    error.status = 400;
    throw error;
  }

  await assertUniqueContact(req, { phone: req.body.phone, email: req.body.email });

  const plan = await req.models.MembershipPlan.findById(req.body.membershipPlanId);
  if (!plan || plan.status !== 'active') {
    const error = new Error('Membership plan not found');
    error.status = 400;
    throw error;
  }

  const startDate = parseYmdIst(req.body.startDate);
  if (!startDate) {
    const error = new Error('Enter a correct start date');
    error.status = 400;
    throw error;
  }

  let expiryDate = calculateExpiry(startDate, plan);
  if (req.body.expiryDate) {
    expiryDate = parseYmdIst(req.body.expiryDate);
    if (!expiryDate) {
      const error = new Error('Enter a correct expiry date');
      error.status = 400;
      throw error;
    }
    if (expiryDate <= startDate) {
      const error = new Error('Expiry date must be after the start date');
      error.status = 400;
      throw error;
    }
  }

  let dateOfBirth = null;
  if (req.body.dateOfBirth) {
    dateOfBirth = parseYmdIst(req.body.dateOfBirth);
    if (!dateOfBirth || Number(String(req.body.dateOfBirth).slice(0, 4)) < 1900) {
      const error = new Error('Enter a correct date of birth');
      error.status = 400;
      throw error;
    }
    if (ymdIst(dateOfBirth) > ymdIst()) {
      const error = new Error('Date of birth cannot be in the future');
      error.status = 400;
      throw error;
    }
  }
  const memberCode = await nextMemberCode(req.models.Member);
  const status = computeMembershipStatus(expiryDate);

  const member = await req.models.Member.create({
    memberCode,
    branchId,
    name: req.body.name,
    phone: req.body.phone,
    email: req.body.email,
    dateOfBirth,
    gender: req.body.gender || '',
    address: req.body.address,
    emergencyContact: req.body.emergencyContact,
    profilePhoto: req.file ? toPublicPath('members', req.file.filename) : req.body.profilePhoto || null,
    createdByTrainerId,
    assignedTrainerId,
    joiningDate: startDate,
    expiryDate,
    status,
    height: req.body.height,
    weight: req.body.weight,
    fitnessGoal: req.body.fitnessGoal,
    healthIssue: req.body.healthIssue,
    remarks: req.body.remarks,
  });

  const membership = await req.models.Membership.create({
    memberId: member._id,
    branchId,
    membershipPlanId: plan._id,
    startDate,
    expiryDate,
    status: status === 'expired' ? 'expired' : 'active',
    createdByTrainerId,
  });

  member.membershipId = membership._id;
  await member.save();
  req.skipBillNotify = true;
  await createAdmissionReceipt(req, { member, membership, plan });

  await req.models.AuditLog.create({
    actorUserId: req.user.userId,
    actorRole: req.user.role,
    branchId,
    action: 'ADMISSION_CREATE',
    entity: 'Member',
    entityId: member._id,
  });

  const savedMember = await req.models.Member.findById(member._id).populate(populateMember);
  const { safeSendAdmissionWelcome } = require('../services/admissionWelcomeService');
  req.welcomeDelivery = await safeSendAdmissionWelcome(req, savedMember);
  try {
    const { processMemberBirthday } = require('../services/birthdayWishService');
    await processMemberBirthday({ member: savedMember, gymName: req.gym?.name });
  } catch (error) {
    console.error('Admission birthday wish failed:', error.message);
  }
  return savedMember;
};

exports.lookupMember = asyncHandler(async (req, res) => {
  const phone = String(req.query.phone || '').trim();
  const email = String(req.query.email || '').trim();

  if (!phone && !email) {
    return res.status(400).json({ message: 'Provide phone or email to look up' });
  }

  const [byPhone, byEmail] = await Promise.all([
    phone ? findMemberByPhone(req.models.Member, phone) : null,
    email ? findMemberByEmail(req.models.Member, email) : null,
  ]);

  const enrich = (item) =>
    item
      ? {
          ...item,
          membershipStatus: displayMembershipStatus(item.status, item.expiryDate),
        }
      : null;

  res.json({
    byPhone: enrich(byPhone),
    byEmail: enrich(byEmail),
  });
});

exports.listBirthdays = asyncHandler(async (req, res) => {
  const { nextBirthdayInfo, birthdayWishStatus } = require('../services/birthdayWishService');
  const windowDays = Math.min(Math.max(Number(req.query.days) || 30, 0), 90);
  const scope = String(req.query.scope || 'all');
  const members = await req.models.Member.find({
    ...req.branchFilter,
    status: { $ne: 'inactive' },
    dateOfBirth: { $exists: true, $ne: null },
  })
    .populate(populateMember)
    .lean();

  const upcomingItems = members
    .map((member) => {
      const info = nextBirthdayInfo(member.dateOfBirth);
      if (!info || info.daysUntil > windowDays) return null;
      return {
        ...member,
        nextBirthday: info.nextBirthday,
        daysUntilBirthday: info.daysUntil,
        birthdayWhen: info.isToday ? 'today' : 'upcoming',
        ...birthdayWishStatus(member, info.wishYear),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.daysUntilBirthday - b.daysUntilBirthday || a.name.localeCompare(b.name));

  const items = upcomingItems.filter((item) => {
    if (scope === 'today') return item.birthdayWhen === 'today';
    if (scope === 'upcoming') return item.birthdayWhen === 'upcoming';
    return true;
  });

  res.json({
    items,
    counts: {
      today: upcomingItems.filter((item) => item.birthdayWhen === 'today').length,
      upcoming: upcomingItems.filter((item) => item.birthdayWhen === 'upcoming').length,
      sent: upcomingItems.filter((item) => item.wishSent).length,
    },
  });
});

exports.listMembers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req);
  const query = buildMemberQuery(req);
  const [items, total] = await Promise.all([
    req.models.Member.find(query)
      .populate(populateMember)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    req.models.Member.countDocuments(query),
  ]);

  const enriched = items.map((item) => ({
    ...item,
    membershipStatus: displayMembershipStatus(item.status, item.expiryDate),
    daysExpired: daysExpired(item.expiryDate),
    daysUntilExpiry: daysUntilExpiry(item.expiryDate),
  }));

  res.json(paginated({ items: enriched, total, page, limit }));
});

exports.getMember = asyncHandler(async (req, res) => {
  const member = await req.models.Member.findOne({
    _id: req.params.id,
    ...req.branchFilter,
  }).populate(populateMember);
  if (!member) return res.status(404).json({ message: 'Member not found' });
  res.json({
    item: {
      ...member.toObject(),
      membershipStatus: displayMembershipStatus(member.status, member.expiryDate),
    },
  });
});

exports.createMember = asyncHandler(async (req, res) => {
  const item = await createAdmission(req);
  res.status(201).json({
    item: {
      ...item.toObject(),
      membershipStatus: displayMembershipStatus(item.status, item.expiryDate),
    },
  });
});

exports.updateMember = asyncHandler(async (req, res) => {
  const memberQuery =
    req.user.role === 'OWNER'
      ? { _id: req.params.id }
      : { _id: req.params.id, ...req.branchFilter };

  const member = await req.models.Member.findOne(memberQuery);
  if (!member) return res.status(404).json({ message: 'Member not found' });

  if (req.user.role === 'TRAINER') {
    delete req.body.branchId;
    delete req.body.createdByTrainerId;
  }

  if (req.body.assignedTrainerId !== undefined) {
    if (req.body.assignedTrainerId) {
      await assertSameBranchTrainer(req, req.body.assignedTrainerId, member.branchId);
      member.assignedTrainerId = req.body.assignedTrainerId;
    } else {
      member.assignedTrainerId = null;
    }
  }

  const nextPhone = req.body.phone !== undefined ? req.body.phone : member.phone;
  const nextEmail = req.body.email !== undefined ? req.body.email : member.email;
  await assertUniqueContact(req, {
    phone: nextPhone,
    email: nextEmail,
    excludeId: member._id,
  });

  const allowed = [
    'name',
    'phone',
    'email',
    'dateOfBirth',
    'gender',
    'address',
    'emergencyContact',
    'height',
    'weight',
    'fitnessGoal',
    'healthIssue',
    'remarks',
    'status',
  ];
  if (req.body.dateOfBirth !== undefined) {
    if (!req.body.dateOfBirth) {
      member.dateOfBirth = null;
    } else {
      const dateOfBirth = parseYmdIst(req.body.dateOfBirth);
      if (!dateOfBirth || Number(String(req.body.dateOfBirth).slice(0, 4)) < 1900) {
        const error = new Error('Enter a correct date of birth');
        error.status = 400;
        throw error;
      }
      if (ymdIst(dateOfBirth) > ymdIst()) {
        const error = new Error('Date of birth cannot be in the future');
        error.status = 400;
        throw error;
      }
      member.dateOfBirth = dateOfBirth;
    }
  }
  allowed.forEach((field) => {
    if (field === 'dateOfBirth') return;
    if (req.body[field] !== undefined) member[field] = req.body[field];
  });
  if (req.body.status === 'active') {
    member.status = computeMembershipStatus(member.expiryDate);
  }
  if (req.body.joiningDate !== undefined && req.body.joiningDate !== null && req.body.joiningDate !== '') {
    const joiningDate = parseYmdIst(req.body.joiningDate);
    if (!joiningDate) {
      const error = new Error('Enter a correct joining date');
      error.status = 400;
      throw error;
    }
    const membership = member.membershipId
      ? await req.models.Membership.findById(member.membershipId)
      : await req.models.Membership.findOne({ memberId: member._id }).sort({ createdAt: -1 });
    const plan = membership
      ? await req.models.MembershipPlan.findById(membership.membershipPlanId)
      : null;
    member.joiningDate = joiningDate;
    if (membership && plan) {
      const expiryDate = calculateExpiry(joiningDate, plan);
      member.expiryDate = expiryDate;
      if (member.status !== 'inactive') {
        member.status = computeMembershipStatus(expiryDate);
      }
      membership.startDate = joiningDate;
      membership.expiryDate = expiryDate;
      membership.status = computeMembershipStatus(expiryDate) === 'expired' ? 'expired' : 'active';
      await membership.save();
    }
  }
  if (req.file) member.profilePhoto = toPublicPath('members', req.file.filename);

  await member.save();
  const item = await req.models.Member.findById(member._id).populate(populateMember);
  res.json({
    item: {
      ...item.toObject(),
      membershipStatus: displayMembershipStatus(item.status, item.expiryDate),
    },
  });
});

exports.assignTrainer = asyncHandler(async (req, res) => {
  const member = await req.models.Member.findOne({
    _id: req.params.id,
    ...req.branchFilter,
  });
  if (!member) return res.status(404).json({ message: 'Member not found' });
  await assertSameBranchTrainer(req, req.body.assignedTrainerId, member.branchId);
  member.assignedTrainerId = req.body.assignedTrainerId;
  await member.save();
  const item = await req.models.Member.findById(member._id).populate(populateMember);
  res.json({
    item: {
      ...item.toObject(),
      membershipStatus: displayMembershipStatus(item.status, item.expiryDate),
    },
  });
});

exports.sendReminder = asyncHandler(async (req, res) => {
  const member = await req.models.Member.findOne({
    _id: req.params.id,
    ...req.branchFilter,
  });
  if (!member) return res.status(404).json({ message: 'Member not found' });

  if (req.user.role === 'TRAINER') {
    const trainerId = String(req.user.trainerId || '');
    const allowed =
      String(member.assignedTrainerId || '') === trainerId ||
      String(member.createdByTrainerId || '') === trainerId;
    if (!allowed) {
      return res.status(403).json({ message: 'You can only remind members assigned to you or added by you' });
    }
  }

  const days = daysUntilExpiry(member.expiryDate);
  if (days == null || days > 7) {
    return res.status(400).json({
      message: 'Reminders can only be sent for members who are expired or expiring within 7 days',
    });
  }

  const result = await sendMembershipReminder({
    member,
    gymName: req.gym?.name || 'the gym',
    force: true,
    source: 'manual',
    triggeredByUserId: req.user.userId,
  });

  await req.models.AuditLog.create({
    actorUserId: req.user.userId,
    actorRole: req.user.role,
    branchId: member.branchId,
    action: 'MEMBER_REMINDER_SEND',
    entity: 'Member',
    entityId: member._id,
  });

  const parts = [...(result.details || [])];
  if (result.problems?.length) parts.push(`Also: ${result.problems.join(' · ')}`);
  if (result.hints?.length) parts.push(result.hints.join('. '));

  res.json({
    item: member,
    result,
    message: parts.join('. ') || 'Reminder processed',
  });
});

exports.deleteMember = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ message: 'Invalid member id' });
  }

  const member = await req.models.Member.findById(req.params.id);
  if (!member) return res.status(404).json({ message: 'Member not found' });

  const [membership, trainer] = await Promise.all([
    member.membershipId
      ? req.models.Membership.findById(member.membershipId).populate('membershipPlanId', 'name').lean()
      : req.models.Membership.findOne({ memberId: member._id }).populate('membershipPlanId', 'name').lean(),
    member.assignedTrainerId
      ? req.models.Trainer.findById(member.assignedTrainerId).select('name').lean()
      : null,
  ]);

  await req.models.MembershipPayment.updateMany(
    { memberId: member._id },
    {
      $set: {
        memberSnapshot: {
          name: member.name,
          memberCode: member.memberCode,
          phone: member.phone,
          email: member.email || '',
          planName: membership?.membershipPlanId?.name || '',
          startDate: membership?.startDate || member.joiningDate,
          expiryDate: membership?.expiryDate || member.expiryDate,
          trainerName: trainer?.name || '',
        },
      },
    }
  );

  await req.models.Membership.deleteMany({ memberId: member._id });

  if (member.profilePhoto) {
    await deleteStoredFile('members', path.basename(String(member.profilePhoto)));
  }

  await req.models.AuditLog.create({
    actorUserId: req.user.userId,
    actorRole: req.user.role,
    branchId: member.branchId,
    action: 'MEMBER_DELETE',
    entity: 'Member',
    entityId: member._id,
  });

  await member.deleteOne();
  res.json({ ok: true, id: String(req.params.id), message: 'Member deleted' });
});

exports.createAdmission = createAdmission;

module.exports.buildMemberQuery = buildMemberQuery;
module.exports.populateMember = populateMember;
