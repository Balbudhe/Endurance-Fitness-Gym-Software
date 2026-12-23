const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const assertJwtSecret = (context) => {
  if (process.env.JWT_SECRET) return true;
  console.error(
    `[config] JWT_SECRET is missing (${context}). Set a stable value in the deployment environment. ` +
      'A missing or rotating secret makes jsonwebtoken reject every request with 401, ' +
      'which logs users out as soon as they open a module.'
  );
  return false;
};

const express = require('express');
const cors = require('cors');
const { connectPlatform, disconnectPlatform } = require('./config/platformDatabase');
const { ensureGymScope } = require('./config/ensureGymScope');
const { getGymConnection } = require('./config/databaseManager');
const { registerGymModels } = require('./models/gym');
const { closeAllGymConnections } = require('./config/databaseManager');
const { ensureDir, uploadRoot, isServerless } = require('./config/cloudStorage');
const { startMembershipReminderJob } = require('./jobs/membershipReminders');
const { startAttendanceFinalizerJob } = require('./jobs/attendanceFinalizer');
const { startBirthdayWishJob } = require('./jobs/birthdayWishes');

const app = express();

const allowedOrigins = [
  process.env.CORS_ORIGIN,
  process.env.FRONTEND_URL,
  'https://localhost:5173',
  'http://localhost:5173',
  'https://127.0.0.1:5173',
  'http://127.0.0.1:5173',
  'https://endurance-fitness-gym-software-pl8c.vercel.app',
]
  .flatMap((value) => String(value || '').split(','))
  .map((value) => value.trim().replace(/\/$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use((req, res, next) => {
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    if (!res.getHeader('Content-Type')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    return originalJson(body);
  };
  next();
});

let initPromise = null;
let jobsStarted = false;

const startBackgroundJobs = () => {
  if (jobsStarted || isServerless()) return;
  jobsStarted = true;
  startMembershipReminderJob();
  startAttendanceFinalizerJob();
  startBirthdayWishJob();
};

const initApp = () => {
  if (!initPromise) {
    initPromise = (async () => {
      assertJwtSecret('server init');
      ensureDir(uploadRoot());
      await connectPlatform();
      registerGymModels(await getGymConnection());
      await ensureGymScope();
    })().catch((error) => {
      initPromise = null;
      throw error;
    });
  }
  return initPromise;
};

app.get('/api/health', (req, res) => res.json({ ok: true }));

// Prewarm endpoint for uptime pings right after a deploy. Registering these
// before the init guard lets platforms keep the instance warm so the first
// real login does not pay the cold-start database cost.
app.get('/api/warm', (req, res) => {
  initApp()
    .then(() => startBackgroundJobs())
    .catch(() => {});
  res.json({ ok: true, warming: true });
});

app.use((req, res, next) => {
  initApp()
    .then(() => {
      startBackgroundJobs();
      next();
    })
    .catch(next);
});

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/branches', require('./routes/branchRoutes'));
app.use('/api/members', require('./routes/memberRoutes'));
app.use('/api/admissions', require('./routes/admissionRoutes'));
app.use('/api/trainers', require('./routes/trainerRoutes'));
app.use('/api/membership-plans', require('./routes/membershipPlanRoutes'));
app.use('/api/memberships', require('./routes/membershipRoutes'));
app.use('/api/payments', require('./routes/paymentRoutes'));
app.use('/api/bills', require('./routes/billRoutes'));
app.use('/api/trainer-attendance', require('./routes/attendanceRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/settings', require('./routes/settingsRoutes'));
app.use('/api/files', require('./routes/fileRoutes'));
app.use('/api/alerts', require('./routes/alertRoutes'));

app.use((req, res) => res.status(404).json({ message: 'Not found' }));

app.use((err, req, res, next) => {
  console.error(err);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    message: err.message || 'Server error',
    ...(err.payload && typeof err.payload === 'object' ? err.payload : {}),
  });
});

const PORT = process.env.PORT || 5000;

const start = async () => {
  if (!assertJwtSecret('server start')) process.exit(1);
  await initApp();
  app.listen(PORT, () => {
    console.log(`Gym SaaS API running on port ${PORT}`);
    startBackgroundJobs();
  });
};

if (!isServerless()) {
  start().catch((error) => {
    console.error('Failed to start server', error);
    process.exit(1);
  });
}

process.on('SIGINT', async () => {
  await closeAllGymConnections();
  await disconnectPlatform();
  process.exit(0);
});

module.exports = app;
