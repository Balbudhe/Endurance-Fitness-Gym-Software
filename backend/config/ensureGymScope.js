const Gym = require('../models/platform/Gym');
const { getPlatformConnection } = require('./platformDatabase');

const GYM_COLLECTIONS = [
  'users',
  'branches',
  'trainers',
  'members',
  'membershipplans',
  'memberships',
  'trainerattendances',
  'membershippayments',
  'auditlogs',
  'alertcampaigns',
];

const dropIndexIfExists = async (collection, name) => {
  try {
    await collection.dropIndex(name);
  } catch (error) {
    if (error.codeName !== 'IndexNotFound' && error.code !== 27) {
      // Ignore missing indexes; log unexpected failures.
      if (!/index not found/i.test(error.message || '')) {
        console.warn(`Could not drop index ${name}:`, error.message);
      }
    }
  }
};

const ensureGymScope = async () => {
  const gym = await Gym().findOne({}).sort({ createdAt: 1 });
  if (!gym) return;

  const conn = getPlatformConnection();
  for (const name of GYM_COLLECTIONS) {
    const collection = conn.db.collection(name);
    await collection.updateMany(
      { $or: [{ gymId: { $exists: false } }, { gymId: null }] },
      { $set: { gymId: gym._id } }
    );
  }

  await dropIndexIfExists(conn.db.collection('branches'), 'branchCode_1');
  await dropIndexIfExists(conn.db.collection('members'), 'memberCode_1');
  await dropIndexIfExists(conn.db.collection('users'), 'email_1');
};

module.exports = { ensureGymScope };
