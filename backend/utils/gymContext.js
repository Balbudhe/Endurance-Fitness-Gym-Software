const { AsyncLocalStorage } = require('async_hooks');

const gymAls = new AsyncLocalStorage();

const runWithGym = (gymId, fn) =>
  gymAls.run({ gymId: gymId ? String(gymId) : null }, fn);

const getGymId = () => gymAls.getStore()?.gymId || null;

module.exports = { runWithGym, getGymId };
