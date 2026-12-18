/**
 * Insert or replace a database name in a MongoDB URI, preserving query string (Atlas-safe).
 * mongodb://host/Gym_management?ssl=true + gym_a → mongodb://host/gym_a?ssl=true
 */
const splitUri = (uri) => {
  if (!uri) throw new Error('MongoDB URI is required');
  const [withoutQuery, query = ''] = String(uri).split('?');
  return { withoutQuery, query };
};

const stripDatabase = (uri) => {
  if (!uri) return uri;
  const { withoutQuery, query } = splitUri(uri);
  const match = withoutQuery.match(/^(mongodb(?:\+srv)?:\/\/[^/]+)(?:\/[^?]*)?$/i);
  const base = match ? `${match[1]}/` : `${withoutQuery.replace(/\/$/, '')}/`;
  return query ? `${base}?${query}` : base.replace(/\/$/, '') || base;
};

const withDatabase = (uri, databaseName) => {
  const stripped = stripDatabase(uri);
  const { withoutQuery, query } = splitUri(stripped);
  const base = withoutQuery.replace(/\/$/, '');
  const next = `${base}/${databaseName}`;
  return query ? `${next}?${query}` : next;
};

const databaseNameFromUri = (uri, fallback = '') => {
  try {
    const { withoutQuery } = splitUri(uri);
    const match = withoutQuery.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?]+)/i);
    return (match && match[1]) || fallback;
  } catch {
    return fallback;
  }
};

const resolveMongoUri = () =>
  process.env.DATABASE_URL ||
  process.env.MONGO_URI ||
  process.env.MONGODB_TENANT_BASE_URI ||
  process.env.MONGODB_PLATFORM_URI ||
  null;

module.exports = {
  withDatabase,
  stripDatabase,
  databaseNameFromUri,
  resolveMongoUri,
};
