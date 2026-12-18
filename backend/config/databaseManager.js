const { getPlatformConnection } = require('./platformDatabase');
const { registerGymModels } = require('../models/gym');

const getGymConnection = async () => {
  const connection = getPlatformConnection();
  registerGymModels(connection);
  return connection;
};

const testConnectionUri = async () => true;

const createAndCacheGymConnection = async () => getGymConnection();

const closeAllGymConnections = async () => {};

const getPlatformConn = () => getPlatformConnection();

module.exports = {
  getGymConnection,
  testConnectionUri,
  createAndCacheGymConnection,
  closeAllGymConnections,
  getPlatformConn,
};
