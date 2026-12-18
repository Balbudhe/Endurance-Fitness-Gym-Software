const mongoose = require('mongoose');
const { resolveMongoUri } = require('../utils/mongoUri');

let platformConnection = null;

const resolvePlatformUri = () => {
  if (process.env.MONGODB_PLATFORM_URI) return process.env.MONGODB_PLATFORM_URI;
  return resolveMongoUri();
};

const connectPlatform = async () => {
  const uri = resolvePlatformUri();
  if (!uri) throw new Error('DATABASE_URL or MONGO_URI is required');
  if (!/^mongodb(\+srv)?:\/\//i.test(uri)) {
    throw new Error('DATABASE_URL must be a MongoDB URI (mongodb:// or mongodb+srv://)');
  }

  if (platformConnection && platformConnection.readyState === 1) {
    return platformConnection;
  }

  platformConnection = mongoose.createConnection(uri, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 15000,
  });

  await platformConnection.asPromise();
  return platformConnection;
};

const getPlatformConnection = () => {
  if (!platformConnection || platformConnection.readyState !== 1) {
    throw new Error('Platform database is not connected');
  }
  return platformConnection;
};

const disconnectPlatform = async () => {
  if (!platformConnection) return;
  await platformConnection.close().catch(() => {});
  platformConnection = null;
};

module.exports = {
  connectPlatform,
  getPlatformConnection,
  disconnectPlatform,
  connectDb: connectPlatform,
  disconnectDb: disconnectPlatform,
};
