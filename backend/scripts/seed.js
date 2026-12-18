require('dotenv').config();
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { connectPlatform, disconnectPlatform } = require('../config/platformDatabase');
const { getGymConnection } = require('../config/databaseManager');
const { registerGymModels } = require('../models/gym');
const { addDays, startOfDay } = require('../utils/dates');
const { resolveMongoUri, stripDatabase } = require('../utils/mongoUri');
const Gym = require('../models/platform/Gym');
const PlatformAdmin = require('../models/platform/PlatformAdmin');
const { runWithGym } = require('../utils/gymContext');

const dropLegacyGymDatabases = async () => {
  const uri = resolveMongoUri();
  if (!uri) return;
  const admin = mongoose.createConnection(stripDatabase(uri), {
    serverSelectionTimeoutMS: 15000,
  });
  await admin.asPromise();
  const { databases } = await admin.db.admin().listDatabases();
  for (const db of databases) {
    const name = String(db.name || '');
    if (/^gym_/i.test(name) && name.toLowerCase() !== 'gym_management') {
      await admin.useDb(name).dropDatabase();
      console.log(`Dropped legacy database ${name}`);
    }
  }
  await admin.close();
};

const clearGymManagement = async (connection) => {
  const collections = await connection.db.listCollections().toArray();
  for (const col of collections) {
    if (col.name.startsWith('system.')) continue;
    await connection.db.collection(col.name).deleteMany({});
  }
};

const run = async () => {
  const platform = await connectPlatform();
  await dropLegacyGymDatabases();
  await clearGymManagement(platform);

  const GymModel = Gym();
  const AdminModel = PlatformAdmin();
  const connection = await getGymConnection();
  const models = registerGymModels(connection);

  const adminHash = await bcrypt.hash('Admin@12345', 10);
  await AdminModel.create({
    name: 'Platform Admin',
    email: 'admin@platform.local',
    password: adminHash,
  });

  const gym = await GymModel.create({
    name: 'FitZone',
    slug: 'fitzone',
    ownerName: 'Arjun Mehta',
    email: 'owner@fitzone.local',
    phone: '9876500001',
    status: 'active',
  });

  await runWithGym(gym._id, () => seedGymData(models, gym));

  await disconnectPlatform();
  process.exit(0);
};

const seedGymData = async (models, gym) => {
  const branches = [
    { key: 'pune', name: 'Pune Main Branch', city: 'Pune', state: 'Maharashtra', address: 'FC Road', phone: '0201111111' },
    { key: 'mumbai', name: 'Mumbai Branch', city: 'Mumbai', state: 'Maharashtra', address: 'Andheri West', phone: '0222222222' },
    { key: 'nagpur', name: 'Nagpur Branch', city: 'Nagpur', state: 'Maharashtra', address: 'Dharampeth', phone: '0712222333' },
  ];

  const branchDocs = {};
  for (const [index, branch] of branches.entries()) {
    branchDocs[branch.key] = await models.Branch.create({
      name: branch.name,
      branchCode: `BR${String(index + 1).padStart(3, '0')}`,
      city: branch.city,
      state: branch.state,
      address: branch.address,
      phone: branch.phone,
      status: 'active',
    });
  }

  const hashedOwner = await bcrypt.hash('Owner@123', 10);
  await models.User.create({
    name: 'Arjun Mehta',
    email: 'owner@fitzone.local',
    password: hashedOwner,
    role: 'OWNER',
    isActive: true,
  });

  const plans = await models.MembershipPlan.create([
    { name: 'Monthly', durationValue: 1, durationUnit: 'month', price: 1500, status: 'active' },
    { name: 'Quarterly', durationValue: 3, durationUnit: 'month', price: 4000, status: 'active' },
    { name: 'Yearly', durationValue: 1, durationUnit: 'year', price: 14000, status: 'active' },
  ]);

  const trainers = [
    { key: 'amit', branchKey: 'pune', name: 'Amit', email: 'amit@fitzone.local', password: 'Trainer@123', phone: '9000000001', specialization: 'Strength', experience: '5 years' },
    { key: 'rahul', branchKey: 'pune', name: 'Rahul', email: 'rahul@fitzone.local', password: 'Trainer@123', phone: '9000000002', specialization: 'Cardio', experience: '4 years' },
    { key: 'sneha', branchKey: 'mumbai', name: 'Sneha', email: 'sneha@fitzone.local', password: 'Trainer@123', phone: '9000000003', specialization: 'Yoga', experience: '6 years' },
    { key: 'rohit', branchKey: 'mumbai', name: 'Rohit', email: 'rohit@fitzone.local', password: 'Trainer@123', phone: '9000000004', specialization: 'HIIT', experience: '3 years' },
    { key: 'karan', branchKey: 'nagpur', name: 'Karan', email: 'karan@fitzone.local', password: 'Trainer@123', phone: '9000000005', specialization: 'CrossFit', experience: '4 years' },
  ];

  const trainerDocs = {};
  for (const trainer of trainers) {
    const hashed = await bcrypt.hash(trainer.password, 10);
    const user = await models.User.create({
      name: trainer.name,
      email: trainer.email,
      password: hashed,
      role: 'TRAINER',
      branchId: branchDocs[trainer.branchKey]._id,
      isActive: true,
    });
    const doc = await models.Trainer.create({
      userId: user._id,
      branchId: branchDocs[trainer.branchKey]._id,
      name: trainer.name,
      email: trainer.email,
      phone: trainer.phone,
      specialization: trainer.specialization,
      experience: trainer.experience,
      joiningDate: addDays(new Date(), -120),
      status: 'active',
    });
    user.trainerId = doc._id;
    await user.save();
    trainerDocs[trainer.key] = doc;
  }

  const members = [
    { name: 'Rahul Sharma', phone: '9811111111', email: 'rs@demo.local', branchKey: 'pune', createdByKey: 'amit', assignedKey: 'rahul', daysAgo: 10, durationDays: 30 },
    { name: 'Vijay Patil', phone: '9811111112', email: 'vp@demo.local', branchKey: 'pune', createdByKey: 'amit', assignedKey: 'amit', daysAgo: 40, durationDays: 30 },
    { name: 'Karan Joshi', phone: '9811111113', email: 'kj@demo.local', branchKey: 'pune', createdByKey: 'rahul', assignedKey: 'rahul', daysAgo: 5, durationDays: 8 },
    { name: 'Sneha Kulkarni', phone: '9811111114', email: 'sk@demo.local', branchKey: 'pune', createdByKey: 'amit', assignedKey: 'rahul', daysAgo: 2, durationDays: 90 },
    { name: 'Vijay Nair', phone: '9822222221', email: 'vn@demo.local', branchKey: 'mumbai', createdByKey: 'sneha', assignedKey: 'rohit', daysAgo: 12, durationDays: 30 },
    { name: 'Meera Shah', phone: '9822222222', email: 'ms@demo.local', branchKey: 'mumbai', createdByKey: 'sneha', assignedKey: 'sneha', daysAgo: 80, durationDays: 30 },
    { name: 'Rohit Desai', phone: '9822222223', email: 'rd@demo.local', branchKey: 'mumbai', createdByKey: 'rohit', assignedKey: 'rohit', daysAgo: 3, durationDays: 6 },
    { name: 'Karan Gupta', phone: '9833333331', email: 'kg@demo.local', branchKey: 'nagpur', createdByKey: 'karan', assignedKey: 'karan', daysAgo: 20, durationDays: 30 },
    { name: 'Ananya Rao', phone: '9833333332', email: 'ar@demo.local', branchKey: 'nagpur', createdByKey: 'karan', assignedKey: 'karan', daysAgo: 50, durationDays: 30 },
  ];

  let i = 1;
  for (const member of members) {
    const start = member.daysAgo ? addDays(new Date(), -member.daysAgo) : new Date();
    const expiry = addDays(start, member.durationDays || 30);
    const branchId = branchDocs[member.branchKey]._id;
    const createdBy = trainerDocs[member.createdByKey]?._id || null;
    const assigned = trainerDocs[member.assignedKey]?._id || createdBy;
    const plan = plans[0];
    const mem = await models.Member.create({
      memberCode: `MEM-${String(i).padStart(4, '0')}`,
      branchId,
      name: member.name,
      phone: member.phone,
      email: member.email,
      gender: 'male',
      createdByTrainerId: createdBy,
      assignedTrainerId: assigned,
      joiningDate: start,
      expiryDate: expiry,
      status: expiry < startOfDay() ? 'expired' : 'active',
      healthIssue: 'None',
    });
    const membership = await models.Membership.create({
      memberId: mem._id,
      branchId,
      membershipPlanId: plan._id,
      startDate: start,
      expiryDate: expiry,
      status: expiry < startOfDay() ? 'expired' : 'active',
      createdByTrainerId: createdBy,
    });
    mem.membershipId = membership._id;
    await mem.save();
    i += 1;
  }

  console.log('Seed complete.');
  console.log(`Gym ${gym.name} stored in Gym_management`);
  console.log('Branches: Pune, Mumbai, Nagpur');
  console.log('Owner   owner@fitzone.local   Owner@123');
  console.log('Trainer amit@fitzone.local    Trainer@123');
};

run().catch(async (error) => {
  console.error(error);
  await disconnectPlatform().catch(() => {});
  process.exit(1);
});
