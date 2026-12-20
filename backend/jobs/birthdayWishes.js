const Gym = require('../models/platform/Gym');
const { getGymConnection } = require('../config/databaseManager');
const { registerGymModels } = require('../models/gym');
const { ymdIst } = require('../utils/dates');
const { runWithGym } = require('../utils/gymContext');
const { processMemberBirthday } = require('../services/birthdayWishService');

const processGym = async (gym) => {
  const connection = await getGymConnection(gym._id);
  const models = registerGymModels(connection);
  const todayYmd = ymdIst();
  const members = await models.Member.find({
    status: { $ne: 'inactive' },
    dateOfBirth: { $ne: null },
    email: { $nin: [null, ''] },
  });

  let sent = 0;
  for (const member of members) {
    try {
      const result = await processMemberBirthday({ member, gymName: gym.name, todayYmd });
      if (result.skipped) continue;
      sent += 1;
      console.log(`Birthday wish sent to ${member.name} (${gym.slug})`);
    } catch (error) {
      console.error(`Birthday wish failed for ${member.name} (${gym.slug}):`, error.message);
    }
  }
  return sent;
};

const runBirthdayWishes = async () => {
  const gyms = await Gym().find({ status: 'active' });
  let total = 0;
  for (const gym of gyms) {
    try {
      total += await runWithGym(gym._id, () => processGym(gym));
    } catch (error) {
      console.error(`Birthday wishes failed for ${gym.slug}:`, error.message);
    }
  }
  console.log(`Birthday wishes finished. Emails sent: ${total}`);
  return total;
};

const istNow = () => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const pick = (type) => parts.find((part) => part.type === type)?.value;
  return {
    hour: Number(pick('hour')),
    key: `${pick('year')}-${pick('month')}-${pick('day')}`,
  };
};

const startBirthdayWishJob = () => {
  const runHour = Number(process.env.BIRTHDAY_HOUR_IST || process.env.REMINDER_HOUR_IST || 9);

  const maybeRun = async (force = false) => {
    const { hour } = istNow();
    if (!force && hour < runHour) return;
    try {
      await runBirthdayWishes();
    } catch (error) {
      console.error('Birthday wish job failed:', error.message);
    }
  };

  setTimeout(() => maybeRun(true), 10000);
  setInterval(() => maybeRun(false), 15 * 60 * 1000);
  console.log(`Birthday wish job scheduled (daily from ${runHour}:00 IST, plus a startup run)`);
};

module.exports = { runBirthdayWishes, startBirthdayWishJob };
