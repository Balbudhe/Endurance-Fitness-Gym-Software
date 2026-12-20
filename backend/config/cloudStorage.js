const fs = require('fs');
const os = require('os');
const path = require('path');
const multer = require('multer');
const mongoose = require('mongoose');
const { getPlatformConnection } = require('./platformDatabase');

const GRIDFS_BUCKET = 'gymFiles';

const isServerless = () =>
  Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME);

const tmpRoot = () => (process.env.VERCEL ? '/tmp' : os.tmpdir());

const isInsideDir = (target, root) => {
  const resolved = path.resolve(target);
  const base = path.resolve(root);
  return resolved === base || resolved.startsWith(`${base}${path.sep}`);
};

const uploadRoot = () => {
  if (isServerless()) {
    const configured = String(process.env.UPLOAD_DIR || '').trim();
    if (configured && path.isAbsolute(configured) && isInsideDir(configured, tmpRoot())) {
      return path.resolve(configured);
    }
    return path.join(tmpRoot(), 'gym-uploads');
  }
  return path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
};

const ensureDir = (dir) => {
  if (isServerless() && !isInsideDir(dir, tmpRoot())) {
    throw new Error(`Refusing to create ${dir} outside the Vercel writable temp directory`);
  }
  fs.mkdirSync(dir, { recursive: true });
};

const storageKey = (folder, filename) => `${folder}/${path.basename(filename)}`;

const mimeFromName = (filename) => {
  const ext = path.extname(filename || '').toLowerCase();
  return (
    {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.pdf': 'application/pdf',
    }[ext] || 'application/octet-stream'
  );
};

const getBucket = () => {
  const connection = getPlatformConnection();
  if (!connection?.db) {
    throw new Error('Platform database is not connected');
  }
  return new mongoose.mongo.GridFSBucket(connection.db, { bucketName: GRIDFS_BUCKET });
};

const findGridFile = async (folder, filename) => {
  const bucket = getBucket();
  const files = await bucket.find({ filename: storageKey(folder, filename) }).limit(1).toArray();
  return files[0] || null;
};

const persistBuffer = async (folder, filename, buffer, contentType) => {
  const safeFolder = String(folder).replace(/[^a-z0-9_-]/gi, '');
  const safeName = path.basename(filename);
  const key = storageKey(safeFolder, safeName);
  const bucket = getBucket();
  const previous = await bucket.find({ filename: key }).toArray();

  const uploaded = await new Promise((resolve, reject) => {
    const stream = bucket.openUploadStream(key, {
      contentType: contentType || mimeFromName(safeName),
      metadata: { folder: safeFolder, filename: safeName },
    });
    stream.on('error', reject);
    stream.on('finish', () => resolve(stream.id));
    stream.end(buffer);
  });

  await Promise.all(
    previous
      .filter((file) => String(file._id) !== String(uploaded))
      .map((file) => bucket.delete(file._id).catch(() => {}))
  );
};

const persistLocalFile = async (folder, filename, filePath, contentType) => {
  const buffer = await fs.promises.readFile(filePath);
  await persistBuffer(folder, filename, buffer, contentType);
};

const persistUploadedFile = async (req) => {
  if (!req.file) return;
  const folder = req.uploadFolder || 'misc';
  const filename = req.file.filename;
  const filePath = req.file.path || resolveFile(folder, filename);
  await persistLocalFile(folder, filename, filePath, req.file.mimetype);
};

const persistUpload = (req, res, next) => {
  persistUploadedFile(req).then(() => next()).catch(next);
};

const cacheGridFileLocally = async (folder, filename, gridFile) => {
  const dest = resolveFile(folder, filename);
  ensureDir(path.dirname(dest));
  await new Promise((resolve, reject) => {
    const writer = fs.createWriteStream(dest);
    getBucket()
      .openDownloadStream(gridFile._id)
      .on('error', reject)
      .pipe(writer)
      .on('error', reject)
      .on('finish', resolve);
  });
  return dest;
};

const findStoredFile = async (folder, filename) => {
  const filePath = resolveFile(folder, filename);
  if (fs.existsSync(filePath)) {
    return { source: 'disk', filePath, contentType: mimeFromName(filename) };
  }

  try {
    const gridFile = await findGridFile(folder, filename);
    if (!gridFile) return null;
    const cachedPath = await cacheGridFileLocally(folder, filename, gridFile);
    return {
      source: 'gridfs',
      filePath: cachedPath,
      contentType: gridFile.contentType || mimeFromName(filename),
    };
  } catch (error) {
    if (!isServerless()) return null;
    throw error;
  }
};

const deleteStoredFile = async (folder, filename) => {
  const filePath = resolveFile(folder, filename);
  await fs.promises.unlink(filePath).catch(() => {});
  try {
    const gridFile = await findGridFile(folder, filename);
    if (gridFile) await getBucket().delete(gridFile._id);
  } catch (error) {
    if (isServerless()) throw error;
  }
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const folder = req.uploadFolder || 'misc';
    const dest = path.join(uploadRoot(), folder);
    ensureDir(dest);
    cb(null, dest);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const gymId = req.user?.gymId || 'gym';
    cb(null, `${gymId}-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  if (!file.mimetype || !file.mimetype.startsWith('image/')) {
    return cb(new Error('Only image files are allowed'));
  }
  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
});

const setUploadFolder = (folder) => (req, res, next) => {
  req.uploadFolder = folder;
  next();
};

const toPublicPath = (folder, filename) => {
  if (!filename) return null;
  return `/api/files/${folder}/${filename}`;
};

const resolveFile = (folder, filename) => {
  const safeFolder = String(folder).replace(/[^a-z0-9_-]/gi, '');
  const safeName = path.basename(filename);
  return path.join(uploadRoot(), safeFolder, safeName);
};

module.exports = {
  upload,
  setUploadFolder,
  persistUpload,
  persistLocalFile,
  persistBuffer,
  findStoredFile,
  deleteStoredFile,
  toPublicPath,
  resolveFile,
  uploadRoot,
  ensureDir,
  isServerless,
};
