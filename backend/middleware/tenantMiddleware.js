const { getGymConnection } = require('../config/databaseManager');
const { registerGymModels } = require('../models/gym');
const { runWithGym } = require('../utils/gymContext');

const tenant = async (req, res, next) => {
  try {
    if (!req.user?.gymId) {
      return res.status(401).json({ message: 'Gym context missing' });
    }
    const connection = await getGymConnection();
    req.gymConnection = connection;
    req.models = registerGymModels(connection);
    runWithGym(req.user.gymId, () => next());
  } catch (error) {
    next(error);
  }
};

module.exports = { tenant };
