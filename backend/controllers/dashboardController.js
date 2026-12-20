const asyncHandler = require('../utils/asyncHandler');
const { expiryFilter, daysUntilExpiry } = require('../services/membershipService');
const { addDays, IST, ymdIst, startOfIstDay, endOfIstDay } = require('../utils/dates');
const { attendanceDateKey, PRESENT_STATUSES } = require('../services/attendanceService');
const { withCollector } = require('../services/paymentService');

const emptyTotals = () => ({ cash: 0, online: 0, total: 0, count: 0 });

const totalsFromAgg = (rows) => {
  const out = emptyTotals();
  (rows || []).forEach((row) => {
    const amount = Number(row.total) || 0;
    const count = Number(row.count) || 0;
    if (row._id === 'cash') out.cash = amount;
    if (row._id === 'online') out.online = amount;
    out.total += amount;
    out.count += count;
  });
  return out;
};

const ADMISSION_DAYS = 14;

const fillAdmissionDays = (rows, from, days = ADMISSION_DAYS) => {
  const counts = new Map((rows || []).map((row) => [row._id, row.count]));
  return Array.from({ length: days }, (_, index) => {
    const day = new Date(from.getTime() + index * 86400000);
    const key = ymdIst(day);
    return { _id: key, count: counts.get(key) || 0 };
  });
};

exports.overview = asyncHandler(async (req, res) => {
  const memberMatch = { ...req.branchFilter, status: { $ne: 'inactive' } };
  const trainerMatch = { ...req.branchFilter, status: 'active' };
  const today = attendanceDateKey();
  const from = startOfIstDay(addDays(new Date(), -(ADMISSION_DAYS - 1)));
  const todayStart = startOfIstDay();
  const todayEnd = endOfIstDay();

  const [
    totalMembers,
    totalTrainers,
    activeMembers,
    expiringSoon,
    expired,
    presentToday,
    recentAdmissions,
    recentAttendance,
    todayPaymentRows,
    recentPayments,
    endingSoonMembers,
  ] = await Promise.all([
    req.models.Member.countDocuments(memberMatch),
    req.models.Trainer.countDocuments(trainerMatch),
    req.models.Member.countDocuments({ ...req.branchFilter, ...expiryFilter('active') }),
    req.models.Member.countDocuments({ ...req.branchFilter, ...expiryFilter('expiring', 7) }),
    req.models.Member.countDocuments({ ...req.branchFilter, ...expiryFilter('expired') }),
    req.models.TrainerAttendance.countDocuments({
      ...req.branchFilter,
      date: today,
      status: { $in: PRESENT_STATUSES },
    }),
    req.models.Member.find(req.branchFilter)
      .sort({ createdAt: -1 })
      .limit(8)
      .populate('branchId', 'name')
      .populate('createdByTrainerId', 'name')
      .populate('assignedTrainerId', 'name')
      .lean(),
    req.models.TrainerAttendance.find({ ...req.branchFilter, date: today })
      .populate('branchId', 'name')
      .populate('trainerId', 'name')
      .lean(),
    req.models.MembershipPayment.aggregate([
      { $match: { ...req.branchFilter, paidAt: { $gte: todayStart, $lte: todayEnd } } },
      { $group: { _id: '$method', total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
    req.models.MembershipPayment.find(req.branchFilter)
      .populate('memberId', 'name memberCode phone')
      .populate({
        path: 'membershipId',
        select: 'membershipPlanId',
        populate: { path: 'membershipPlanId', select: 'name' },
      })
      .sort({ paidAt: -1, createdAt: -1 })
      .limit(6)
      .lean(),
    req.models.Member.find({ ...req.branchFilter, ...expiryFilter('expiring', 7) })
      .sort({ expiryDate: 1, name: 1 })
      .limit(6)
      .select('name expiryDate memberCode')
      .lean(),
  ]);

  const collectedToday = totalsFromAgg(todayPaymentRows);
  const recentPaymentItems = (recentPayments || []).map((item) => {
    const mapped = withCollector(item);
    return {
      ...mapped,
      memberName: mapped.memberId?.name || mapped.memberSnapshot?.name || 'Member',
      planName: mapped.membershipId?.membershipPlanId?.name || null,
    };
  });
  const endingSoon = (endingSoonMembers || []).map((member) => ({
    ...member,
    daysLeft: daysUntilExpiry(member.expiryDate),
  }));

  const admissionsByDayRaw = await req.models.Member.aggregate([
    { $match: { ...req.branchFilter, createdAt: { $gte: from } } },
    {
      $group: {
        _id: {
          $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: IST },
        },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);
  const admissionsByDay = fillAdmissionDays(admissionsByDayRaw, from);

  let myStats = null;
  if (req.user.role === 'TRAINER') {
    const trainerId = req.user.trainerId;
    const [myAdmissions, myMembers, myExpiring, myExpired, todayAttendance] = await Promise.all([
      req.models.Member.countDocuments({ createdByTrainerId: trainerId }),
      req.models.Member.countDocuments({ assignedTrainerId: trainerId, status: { $ne: 'inactive' } }),
      req.models.Member.countDocuments({ assignedTrainerId: trainerId, ...expiryFilter('expiring', 7) }),
      req.models.Member.countDocuments({ assignedTrainerId: trainerId, ...expiryFilter('expired') }),
      req.models.TrainerAttendance.findOne({ trainerId, date: today }),
    ]);
    myStats = {
      myAdmissions,
      myMembers,
      myExpiring,
      myExpired,
      todayAttendance,
    };
  }

  res.json({
    stats: {
      totalMembers,
      totalTrainers,
      activeMembers,
      expiringSoon,
      expired,
      presentToday,
    },
    recentAdmissions,
    recentAttendance,
    recentPayments: recentPaymentItems,
    endingSoonMembers: endingSoon,
    collectedToday,
    cashInHand: { total: collectedToday.cash },
    admissionsByDay,
    myStats,
  });
});
