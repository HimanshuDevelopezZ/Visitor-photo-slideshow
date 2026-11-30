const path = require('path');
require('dotenv').config();

const ROOT_DIR = path.resolve(__dirname, '..');

const config = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  maxFileSizeMb: Number(process.env.MAX_FILE_SIZE_MB) || 5,
  get maxFileSizeBytes() {
    return this.maxFileSizeMb * 1024 * 1024;
  },
  maxFilesPerUpload: Number(process.env.MAX_FILES_PER_UPLOAD) || 5,
  slideDurationMs: Number(process.env.SLIDE_DURATION_MS) || 6000,
  maxQueuePhotos: Number(process.env.MAX_QUEUE_PHOTOS) || 50,
  uploadDir: path.resolve(ROOT_DIR, process.env.UPLOAD_DIR || './uploads'),
  dataDir: path.resolve(ROOT_DIR, process.env.DATA_DIR || './data'),
  publicDir: path.resolve(ROOT_DIR, 'public'),
};

module.exports = config;
