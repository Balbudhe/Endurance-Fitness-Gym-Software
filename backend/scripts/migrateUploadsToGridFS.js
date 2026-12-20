/**
 * Copy existing local upload files into MongoDB GridFS.
 * Does not delete or move files in UPLOAD_DIR.
 */
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { connectPlatform, disconnectPlatform } = require('../config/platformDatabase');
const { persistLocalFile, uploadRoot } = require('../config/cloudStorage');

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

const walkFiles = (dir) => {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) return walkFiles(fullPath);
    if (entry.isFile()) return [fullPath];
    return [];
  });
};

const run = async () => {
  await connectPlatform();
  const root = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
  const files = walkFiles(root);
  let copied = 0;
  let failed = 0;

  for (const filePath of files) {
    const relative = path.relative(root, filePath);
    const folder = relative.split(path.sep)[0];
    const filename = path.basename(filePath);
    if (!folder || folder === filename) continue;
    try {
      await persistLocalFile(folder, filename, filePath, mimeFromName(filename));
      copied += 1;
      if (copied % 50 === 0) {
        console.log(`Copied ${copied}/${files.length}`);
      }
    } catch (error) {
      failed += 1;
      console.error(`Failed ${relative}: ${error.message}`);
    }
  }

  console.log({ root: uploadRoot(), files: files.length, copied, failed });
  await disconnectPlatform();
  if (failed) process.exit(1);
};

run().catch(async (error) => {
  console.error(error.message);
  await disconnectPlatform().catch(() => {});
  process.exit(1);
});
