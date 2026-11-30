const express = require('express');
const multer = require('multer');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const config = require('../config');
const store = require('../store');
const sse = require('../sse');
const { ALLOWED_TYPES, hasValidImageSignature, validateVisitorInput } = require('../validation');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.maxFileSizeBytes,
    files: config.maxFilesPerUpload,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_TYPES[file.mimetype]) {
      const err = new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname);
      err.message = `Unsupported file type "${file.mimetype}". Only JPEG, PNG, WebP, and GIF images are allowed.`;
      return cb(err);
    }
    cb(null, true);
  },
});

function createApiRouter() {
  const router = express.Router();

  router.post('/visitors/lookup', async (req, res, next) => {
    try {
      const name = String(req.body?.name || '').trim();
      const passcode = String(req.body?.passcode || '').trim();
      if (name.length < 2) {
        return res.status(400).json({ error: 'Please enter at least 2 characters for your name.' });
      }
      const result = await store.getVisitorHistory(name, passcode);
      res.json({
        found: result.found,
        visitor: result.visitor
          ? {
              id: result.visitor.id,
              name: result.visitor.name,
              visitCount: result.visitor.visitCount,
              lastVisitAt: result.visitor.lastVisitAt,
            }
          : null,
        previousPhotoCount: result.photos.length,
        previousPhotos: result.photos,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/upload', upload.array('photos', config.maxFilesPerUpload), async (req, res, next) => {
    try {
      const validation = validateVisitorInput({
        name: req.body?.name,
        passcode: req.body?.passcode,
        consent: req.body?.consent,
      });

      if (!validation.valid) {
        return res.status(400).json({ error: validation.error });
      }

      const files = req.files || [];
      if (files.length === 0) {
        return res.status(400).json({ error: 'Please select at least one photo to upload.' });
      }

      for (const file of files) {
        if (!hasValidImageSignature(file.buffer, file.mimetype)) {
          return res.status(400).json({
            error: `File "${file.originalname}" failed image signature validation.`,
          });
        }
      }

      await store.ensureStorageReady();

      const savedFiles = [];
      for (const file of files) {
        const ext = ALLOWED_TYPES[file.mimetype];
        const filename = `${Date.now()}-${crypto.randomUUID()}${ext}`;
        const destPath = path.join(config.uploadDir, filename);
        await fsp.writeFile(destPath, file.buffer);
        savedFiles.push({
          filename,
          originalName: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: file.size,
        });
      }

      const { visitor, isReturning, previousPhotos } = await store.findOrCreateVisitor(
        validation.cleanName,
        validation.cleanPasscode
      );

      const uploadedPhotos = await store.addPhotos(visitor.id, visitor.name, savedFiles);

      sse.broadcast('photos_added', {
        visitor: {
          id: visitor.id,
          name: visitor.name,
          visitCount: visitor.visitCount,
        },
        isReturning,
        newPhotos: uploadedPhotos,
        previousPhotos,
      });

      res.status(201).json({
        message: isReturning
          ? `Welcome back, ${visitor.name}! Playing your new and previous photos on the display.`
          : `Welcome, ${visitor.name}! Your photos are now playing on the display.`,
        visitor: {
          id: visitor.id,
          name: visitor.name,
          visitCount: visitor.visitCount,
        },
        isReturning,
        uploadedPhotos,
        previousPhotos,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/slideshow/photos', async (_req, res, next) => {
    try {
      const photos = await store.getSlideshowPhotos(config.maxQueuePhotos);
      res.json({
        slideDurationMs: config.slideDurationMs,
        photos,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/visitors/:id/revoke', async (req, res, next) => {
    try {
      const visitorId = req.params.id;
      const removedCount = await store.revokeVisitorConsent(visitorId);
      if (removedCount > 0) {
        sse.broadcast('photos_revoked', { visitorId });
      }
      res.json({
        revoked: true,
        removedCount,
      });
    } catch (err) {
      next(err);
    }
  });

  router.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          error: `Each photo must be ${config.maxFileSizeMb} MB or smaller.`,
        });
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({
          error: `You can upload at most ${config.maxFilesPerUpload} photos at once.`,
        });
      }
      return res.status(400).json({ error: err.message || 'Invalid file upload.' });
    }

    console.error('API Error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return router;
}

module.exports = { createApiRouter };
