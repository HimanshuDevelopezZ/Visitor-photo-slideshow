const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');

const DB_FILE = path.join(config.dataDir, 'db.json');

const DEFAULT_DB = {
  visitors: [],
  photos: [],
};

// Serialize all writes so concurrent uploads never corrupt db.json.
let writeQueue = Promise.resolve();

function enqueueWrite(task) {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {});
  return next;
}

function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function buildVisitorKey(name, passcode) {
  const cleanName = normalizeText(name);
  const cleanCode = normalizeText(passcode);
  return `${cleanName}::${cleanCode}`;
}

async function ensureStorageReady() {
  await fsp.mkdir(config.uploadDir, { recursive: true });
  await fsp.mkdir(config.dataDir, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    await fsp.writeFile(DB_FILE, JSON.stringify(DEFAULT_DB, null, 2), 'utf8');
  }
}

async function readDb() {
  await ensureStorageReady();
  const raw = await fsp.readFile(DB_FILE, 'utf8');
  try {
    const parsed = JSON.parse(raw);
    return {
      visitors: Array.isArray(parsed.visitors) ? parsed.visitors : [],
      photos: Array.isArray(parsed.photos) ? parsed.photos : [],
    };
  } catch {
    return { visitors: [], photos: [] };
  }
}

async function writeDb(db) {
  await ensureStorageReady();
  const tempFile = `${DB_FILE}.${crypto.randomUUID()}.tmp`;
  await fsp.writeFile(tempFile, JSON.stringify(db, null, 2), 'utf8');
  await fsp.rename(tempFile, DB_FILE);
}

/**
 * Finds an existing visitor by normalized name + passcode, or creates a new one.
 * Returns the visitor record, whether they are returning, and their active photos.
 */
async function findOrCreateVisitor(name, passcode = '') {
  return enqueueWrite(async () => {
    const db = await readDb();
    const key = buildVisitorKey(name, passcode);
    const now = new Date().toISOString();

    let visitor = db.visitors.find((v) => v.key === key);
    let isReturning = false;

    if (visitor) {
      isReturning = true;
      visitor.lastVisitAt = now;
      visitor.visitCount += 1;
    } else {
      visitor = {
        id: crypto.randomUUID(),
        key,
        name: String(name).trim(),
        hasPasscode: Boolean(String(passcode || '').trim()),
        createdAt: now,
        lastVisitAt: now,
        visitCount: 1,
      };
      db.visitors.push(visitor);
    }

    await writeDb(db);

    const previousPhotos = db.photos.filter(
      (p) => p.visitorId === visitor.id && p.active && p.consentGiven
    );

    return { visitor, isReturning, previousPhotos };
  });
}

async function addPhotos(visitorId, visitorName, photoItems) {
  return enqueueWrite(async () => {
    const db = await readDb();
    const now = new Date().toISOString();

    const created = photoItems.map((item) => ({
      id: crypto.randomUUID(),
      visitorId,
      visitorName,
      filename: item.filename,
      originalName: item.originalName,
      mimeType: item.mimeType,
      sizeBytes: item.sizeBytes,
      url: `/uploads/${encodeURIComponent(item.filename)}`,
      uploadedAt: now,
      consentGiven: true,
      active: true,
    }));

    db.photos.push(...created);
    await writeDb(db);
    return created;
  });
}

async function getSlideshowPhotos(limit = config.maxQueuePhotos) {
  const db = await readDb();
  const active = db.photos.filter((p) => p.active && p.consentGiven);
  return active.slice(-limit);
}

async function getVisitorHistory(name, passcode = '') {
  const db = await readDb();
  const key = buildVisitorKey(name, passcode);
  const visitor = db.visitors.find((v) => v.key === key);
  if (!visitor) {
    return { found: false, visitor: null, photos: [] };
  }
  const photos = db.photos.filter(
    (p) => p.visitorId === visitor.id && p.active && p.consentGiven
  );
  return { found: true, visitor, photos };
}

async function revokeVisitorConsent(visitorId) {
  return enqueueWrite(async () => {
    const db = await readDb();
    let updatedCount = 0;
    for (const photo of db.photos) {
      if (photo.visitorId === visitorId && photo.active) {
        photo.active = false;
        photo.consentGiven = false;
        updatedCount += 1;
      }
    }
    await writeDb(db);
    return updatedCount;
  });
}

module.exports = {
  ensureStorageReady,
  findOrCreateVisitor,
  addPhotos,
  getSlideshowPhotos,
  getVisitorHistory,
  revokeVisitorConsent,
  buildVisitorKey,
};
