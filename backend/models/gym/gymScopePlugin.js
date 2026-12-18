const { Schema } = require('mongoose');
const { getGymId } = require('../../utils/gymContext');

const QUERY_HOOKS = [
  'find',
  'findOne',
  'findOneAndUpdate',
  'findOneAndDelete',
  'countDocuments',
  'updateMany',
  'updateOne',
  'deleteMany',
  'deleteOne',
];

module.exports = function gymScopePlugin(schema) {
  schema.add({
    gymId: { type: Schema.Types.ObjectId, ref: 'Gym', index: true },
  });

  schema.pre(QUERY_HOOKS, function applyGymFilter() {
    const gymId = getGymId();
    if (!gymId) return;
    const query = this.getQuery();
    if (query.gymId == null) this.where({ gymId });
  });

  schema.pre('save', function assignGymId() {
    const gymId = getGymId();
    if (gymId && !this.gymId) this.gymId = gymId;
  });

  schema.pre('insertMany', function assignGymIds(next, docs) {
    const gymId = getGymId();
    const list = Array.isArray(docs) ? docs : Array.isArray(next) ? next : null;
    if (gymId && list) {
      list.forEach((doc) => {
        if (doc && !doc.gymId) doc.gymId = gymId;
      });
    }
    if (typeof next === 'function') next();
  });
};
