const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const asyncHandler = require('../utils/asyncHandler');
const { uniqueSlug } = require('../utils/slug');
const { sendPasswordResetEmail } = require('../services/emailService');
const { attendanceDateKey } = require('../services/attendanceService');
const { getGymConnection } = require('../config/databaseManager');
const { registerGymModels } = require('../models/gym');
const Gym = require('../models/platform/Gym');
const { runWithGym } = require('../utils/gymContext');

const signToken = (user, gymId) =>
  jwt.sign(
    {
      userId: String(user._id),
      gymId: String(gymId),
      role: user.role,
      branchId: user.branchId ? String(user.branchId) : null,
      trainerId: user.trainerId ? String(user.trainerId) : null,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );

const resolveFrontendUrl = (req) => {
  const configured = String(process.env.FRONTEND_URL || '').trim().replace(/\/$/, '');
  const origin = String(req.get('origin') || '').trim().replace(/\/$/, '');
  let refererOrigin = '';
  try {
    const referer = String(req.get('referer') || '').trim();
    if (referer) refererOrigin = new URL(referer).origin;
  } catch {
    refererOrigin = '';
  }

  const candidate = origin || refererOrigin || configured || 'https://localhost:5173';
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return configured || 'https://localhost:5173';
    }
    return url.origin;
  } catch {
    return configured || 'https://localhost:5173';
  }
};

const publicUser = (user, gym, extra = {}) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  branchId: user.branchId || null,
  trainerId: user.trainerId || null,
  profilePhoto: user.profilePhoto || null,
  gymId: gym._id,
  gymName: gym.name,
  gymSlug: gym.slug,
  paymentsEnabled: Boolean(gym.paymentsEnabled),
  ...extra,
});

const DEFAULT_PLANS = [
  { name: 'Monthly', durationValue: 1, durationUnit: 'month', price: 1500, description: '1 month access', status: 'active' },
  { name: 'Quarterly', durationValue: 3, durationUnit: 'month', price: 4000, description: '3 months access', status: 'active' },
  { name: 'Yearly', durationValue: 1, durationUnit: 'year', price: 14000, description: '12 months access', status: 'active' },
];

const cleanupGymSetup = async (models, gymId) => {
  if (!gymId || !models) return;
  await runWithGym(gymId, async () => {
    await Promise.all([
      models.AuditLog.deleteMany({}),
      models.MembershipPlan.deleteMany({}),
      models.User.deleteMany({}),
      models.Branch.deleteMany({}),
    ]);
  });
  await Gym().deleteOne({ _id: gymId });
};

const completeGymSetup = async ({ gym, ownerName, email, password, models }) =>
  runWithGym(gym._id, async () => {
    let mainBranch = await models.Branch.findOne({ branchCode: 'BR001' });
    if (!mainBranch) {
      mainBranch = await models.Branch.create({
        name: 'Main Branch',
        branchCode: 'BR001',
        status: 'active',
      });
    }

    let owner = await models.User.findOne({ email, role: 'OWNER' }).select('+password');
    if (!owner) {
      const hashed = await bcrypt.hash(password, 10);
      owner = await models.User.create({
        name: ownerName,
        email,
        password: hashed,
        role: 'OWNER',
        branchId: null,
        trainerId: null,
        isActive: true,
      });
    }

    const planCount = await models.MembershipPlan.countDocuments({});
    if (planCount === 0) {
      for (const plan of DEFAULT_PLANS) {
        await models.MembershipPlan.create(plan);
      }
    }

    await models.AuditLog.create({
      actorUserId: owner._id,
      actorRole: 'OWNER',
      action: 'GYM_SIGNUP',
      entity: 'Gym',
      entityId: gym._id,
      meta: { branchId: mainBranch._id },
    });

    return { owner, mainBranch };
  });

exports.signup = asyncHandler(async (req, res) => {
  const { name, ownerName, email, phone, password } = req.body;
  if (!name || !ownerName || !email || !password) {
    return res.status(400).json({ message: 'Gym name, owner name, email and password are required' });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ message: 'Password must be at least 8 characters' });
  }

  const GymModel = Gym();
  const normalizedEmail = String(email).toLowerCase().trim();
  const connection = await getGymConnection();
  const models = registerGymModels(connection);

  let gym = await GymModel.findOne({ email: normalizedEmail });
  if (gym) {
    const existingOwner = await runWithGym(gym._id, () =>
      models.User.findOne({ email: normalizedEmail, role: 'OWNER' })
    );
    if (existingOwner) {
      return res.status(409).json({ message: 'A gym with this email already exists' });
    }
  } else {
    const slug = await uniqueSlug(name, async (candidate) => GymModel.exists({ slug: candidate }));
    gym = await GymModel.create({
      name: String(name).trim(),
      slug,
      ownerName: String(ownerName).trim(),
      email: normalizedEmail,
      phone: phone || null,
      status: 'active',
    });
  }

  let created;
  try {
    created = await completeGymSetup({
      gym,
      ownerName: String(ownerName).trim(),
      email: normalizedEmail,
      password: String(password),
      models,
    });
  } catch (error) {
    const hasOwner = await runWithGym(gym._id, () =>
      models.User.findOne({ email: normalizedEmail, role: 'OWNER' })
    );
    if (!hasOwner) {
      await cleanupGymSetup(models, gym._id).catch(() => {});
    }
    throw error;
  }

  const token = signToken(created.owner, gym._id);
  res.status(201).json({
    token,
    user: publicUser(created.owner, gym, { defaultBranchId: created.mainBranch._id }),
  });
});

const findAccountByEmail = async (email) => {
  const normalizedEmail = String(email || '').toLowerCase().trim();
  if (!normalizedEmail) return null;

  const connection = await getGymConnection();
  const models = registerGymModels(connection);
  const user = await models.User.findOne({ email: normalizedEmail }).select('+password');
  if (!user) return null;

  const gym = user.gymId
    ? await Gym().findById(user.gymId)
    : await Gym().findOne({ status: 'active' });
  if (!gym || gym.status !== 'active') return null;
  return { gym, user, models };
};

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required' });
  }

  const account = await findAccountByEmail(email);
  if (!account || !account.user.isActive) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }

  const { gym, user, models } = account;
  const ok = await bcrypt.compare(password, user.password);
  if (!ok) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }

  user.lastLogin = new Date();
  await user.save();

  let branchName = null;
  if (user.branchId) {
    const branch = await models.Branch.findById(user.branchId);
    branchName = branch?.name || null;
  }

  const token = signToken(user, gym._id);
  res.json({
    token,
    user: publicUser(user, gym, { branchName }),
  });
});

exports.logout = asyncHandler(async (req, res) => {
  if (req.user.role === 'TRAINER' && req.user.trainerId) {
    const openShift = await req.models.TrainerAttendance.findOne({
      trainerId: req.user.trainerId,
      date: attendanceDateKey(),
      checkInTime: { $ne: null },
      checkOutTime: null,
    });
    if (openShift) {
      return res.status(409).json({
        message: 'Check out before logging out. Location tracking stays on until you check out.',
        onShift: true,
      });
    }
  }
  res.json({ ok: true });
});

exports.me = asyncHandler(async (req, res) => {
  const user = await req.models.User.findById(req.user.userId);
  if (!user) return res.status(404).json({ message: 'User not found' });

  let branchName = null;
  if (user.branchId) {
    const branch = await req.models.Branch.findById(user.branchId);
    branchName = branch?.name || null;
  }

  res.json({ user: publicUser(user, req.gym, { branchName }) });
});

exports.changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword || newPassword.length < 8) {
    return res.status(400).json({ message: 'Current password and a new password (8+ characters) are required' });
  }

  const user = await req.models.User.findById(req.user.userId).select('+password');
  const ok = await bcrypt.compare(currentPassword, user.password);
  if (!ok) return res.status(400).json({ message: 'Current password is incorrect' });

  user.password = await bcrypt.hash(newPassword, 10);
  await user.save();
  res.json({ message: 'Password updated' });
});

exports.forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ message: 'Email is required' });
  }

  const genericMessage =
    'If an account exists for that email, a password reset link has been sent.';

  const account = await findAccountByEmail(email);
  if (!account) {
    return res.json({ message: genericMessage });
  }

  const { gym, user } = account;

  if (!user || !user.isActive) {
    return res.json({ message: genericMessage });
  }

  const resetToken = jwt.sign(
    {
      purpose: 'password_reset',
      userId: String(user._id),
      gymId: String(gym._id),
      email: user.email,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.RESET_TOKEN_EXPIRES_IN || '1h' }
  );

  const frontendUrl = resolveFrontendUrl(req);
  // Path segment is more reliable in email clients than a long ?token= query string.
  const resetUrl = `${frontendUrl}/reset-password/${encodeURIComponent(resetToken)}`;

  await sendPasswordResetEmail({
    to: user.email,
    name: user.name,
    resetUrl,
  });

  res.json({ message: genericMessage });
});

exports.resetPassword = asyncHandler(async (req, res) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword) {
    return res.status(400).json({ message: 'Reset token and new password are required' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ message: 'Password must be at least 8 characters' });
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(400).json({ message: 'Reset link is invalid or has expired' });
  }

  if (payload.purpose !== 'password_reset' || !payload.userId || !payload.gymId) {
    return res.status(400).json({ message: 'Reset link is invalid or has expired' });
  }

  const GymModel = Gym();
  const gym = await GymModel.findById(payload.gymId);
  if (!gym || gym.status !== 'active') {
    return res.status(400).json({ message: 'Reset link is invalid or has expired' });
  }

  const connection = await getGymConnection();
  const models = registerGymModels(connection);
  const user = await runWithGym(gym._id, () =>
    models.User.findById(payload.userId).select('+password')
  );
  if (!user || !user.isActive) {
    return res.status(400).json({ message: 'Reset link is invalid or has expired' });
  }

  if (payload.email && String(payload.email).toLowerCase() !== String(user.email).toLowerCase()) {
    return res.status(400).json({ message: 'Reset link is invalid or has expired' });
  }

  await runWithGym(gym._id, async () => {
    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();
    await models.AuditLog.create({
      actorUserId: user._id,
      actorRole: user.role,
      action: 'PASSWORD_RESET',
      entity: 'User',
      entityId: user._id,
    });
  });

  res.json({ message: 'Password updated successfully. You can sign in now.' });
});
