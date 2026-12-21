const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, paginated } = require('../utils/pagination');
const { parseYmdIst, startOfDay, addDays } = require('../utils/dates');
const { calculateExpiry, computeMembershipStatus } = require('../services/membershipService');
const { createMembershipPayment } = require('../services/paymentService');

exports.listPlans = asyncHandler(async (req, res) => {
  const items = await req.models.MembershipPlan.find().sort({ price: 1 });
  res.json({ items });
});

exports.createPlan = asyncHandler(async (req, res) => {
  const { name, durationValue, durationUnit, price, description } = req.body;
  if (!name || !durationValue || price === undefined) {
    return res.status(400).json({ message: 'Name, duration and price are required' });
  }
  const item = await req.models.MembershipPlan.create({
    name,
    durationValue,
    durationUnit: durationUnit || 'month',
    price,
    description,
    status: 'active',
  });
  res.status(201).json({ item });
});

exports.updatePlan = asyncHandler(async (req, res) => {
  const item = await req.models.MembershipPlan.findById(req.params.id);
  if (!item) return res.status(404).json({ message: 'Plan not found' });
  ['name', 'durationValue', 'durationUnit', 'price', 'description', 'status'].forEach((field) => {
    if (req.body[field] !== undefined) item[field] = req.body[field];
  });
  await item.save();
  res.json({ item });
});

exports.deletePlan = asyncHandler(async (req, res) => {
  const item = await req.models.MembershipPlan.findById(req.params.id);
  if (!item) return res.status(404).json({ message: 'Plan not found' });

  const inUse = await req.models.Membership.countDocuments({ membershipPlanId: item._id });
  if (inUse) {
    return res.status(409).json({
      message: `This plan is used by ${inUse} membership${inUse === 1 ? '' : 's'}. Set it to inactive instead of deleting.`,
    });
  }

  await item.deleteOne();
  res.json({ ok: true, id: String(item._id) });
});

exports.listMemberships = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req);
  const query = { ...req.branchFilter };
  if (req.query.memberId) query.memberId = req.query.memberId;
  if (req.query.status) query.status = req.query.status;

  const [items, total] = await Promise.all([
    req.models.Membership.find(query)
      .populate('memberId', 'name memberCode phone')
      .populate('branchId', 'name')
      .populate('membershipPlanId', 'name price durationValue durationUnit')
      .populate('createdByTrainerId', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    req.models.Membership.countDocuments(query),
  ]);
  res.json(paginated({ items, total, page, limit }));
});

exports.createMembership = asyncHandler(async (req, res) => {
  const member = await req.models.Member.findOne({
    _id: req.body.memberId,
    ...req.branchFilter,
  });
  if (!member) return res.status(404).json({ message: 'Member not found' });

  const plan = await req.models.MembershipPlan.findById(req.body.membershipPlanId);
  if (!plan || plan.status !== 'active') {
    return res.status(400).json({ message: 'Select an active membership plan' });
  }

  if (req.body.startDate && !parseYmdIst(req.body.startDate)) {
    return res.status(400).json({ message: 'Enter a correct start date' });
  }
  let startDate = req.body.startDate ? parseYmdIst(req.body.startDate) : null;
  if (!startDate) {
    const currentExpiry = member.expiryDate ? startOfDay(new Date(member.expiryDate)) : null;
    const today = startOfDay(new Date());
    startDate = currentExpiry && currentExpiry > today ? addDays(currentExpiry, 1) : today;
  }
  let expiryDate = req.body.expiryDate ? parseYmdIst(req.body.expiryDate) : null;
  if (req.body.expiryDate && !expiryDate) {
    return res.status(400).json({ message: 'Enter a correct expiry date' });
  }
  if (!expiryDate) {
    expiryDate = calculateExpiry(startDate, plan);
  }
  if (expiryDate <= startDate) {
    return res.status(400).json({ message: 'Expiry date must be after the start date' });
  }
  const status = computeMembershipStatus(expiryDate) === 'expired' ? 'expired' : 'active';
  const createdByTrainerId =
    req.user.role === 'TRAINER' ? req.user.trainerId : req.body.createdByTrainerId || null;

  const item = await req.models.Membership.create({
    memberId: member._id,
    branchId: member.branchId,
    membershipPlanId: plan._id,
    startDate,
    expiryDate,
    status,
    createdByTrainerId,
  });

  member.membershipId = item._id;
  member.joiningDate = startDate;
  member.expiryDate = expiryDate;
  member.status = status === 'expired' ? 'expired' : 'active';
  await member.save();
  await createMembershipPayment(req, { member, membership: item, plan });

  res.status(201).json({ item, bill: req.billDelivery || null });
});
