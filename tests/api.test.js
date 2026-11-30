const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Isolate test storage before loading config/server modules
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'visitor-slideshow-test-'));
process.env.UPLOAD_DIR = path.join(tempRoot, 'uploads');
process.env.DATA_DIR = path.join(tempRoot, 'data');
process.env.MAX_FILE_SIZE_MB = '5';
process.env.MAX_FILES_PER_UPLOAD = '5';

const { createApp } = require('../src/server');
const { hasValidImageSignature, validateVisitorInput } = require('../src/validation');

// Minimal valid 1x1 PNG binary buffer
const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

// Minimal valid JPEG header bytes (> 12 bytes)
const VALID_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
]);

describe('Validation helpers', () => {
  it('accepts valid PNG and JPEG magic bytes and rejects spoofed buffers', () => {
    assert.equal(hasValidImageSignature(VALID_PNG, 'image/png'), true);
    assert.equal(hasValidImageSignature(VALID_JPEG, 'image/jpeg'), true);
    assert.equal(
      hasValidImageSignature(Buffer.from('<html>not a png</html>'), 'image/png'),
      false
    );
  });

  it('requires visitor name and public display consent', () => {
    assert.equal(validateVisitorInput({ name: 'A', consent: true }).valid, false);
    assert.equal(validateVisitorInput({ name: 'Asha', consent: false }).valid, false);
    assert.equal(
      validateVisitorInput({ name: 'Asha', passcode: '1234', consent: true }).valid,
      true
    );
  });
});

describe('Visitor Photo Slideshow API', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://localhost:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('rejects upload without consent and rejects spoofed image bytes', async () => {
    const noConsentForm = new FormData();
    noConsentForm.append('name', 'Riya');
    noConsentForm.append('consent', 'false');
    noConsentForm.append('photos', new Blob([VALID_PNG], { type: 'image/png' }), 'ok.png');

    const res1 = await fetch(`${baseUrl}/api/upload`, { method: 'POST', body: noConsentForm });
    assert.equal(res1.status, 400);

    const spoofForm = new FormData();
    spoofForm.append('name', 'Riya');
    spoofForm.append('consent', 'true');
    spoofForm.append('photos', new Blob([Buffer.from('fake-image-data-12345')], { type: 'image/png' }), 'spoof.png');

    const res2 = await fetch(`${baseUrl}/api/upload`, { method: 'POST', body: spoofForm });
    assert.equal(res2.status, 400);
    const body2 = await res2.json();
    assert.match(body2.error, /signature validation/i);
  });

  it('uploads a valid photo and replays previous photos for returning visitors', async () => {
    const firstForm = new FormData();
    firstForm.append('name', 'Kabir');
    firstForm.append('passcode', '4242');
    firstForm.append('consent', 'true');
    firstForm.append('photos', new Blob([VALID_PNG], { type: 'image/png' }), 'visit1.png');

    const res1 = await fetch(`${baseUrl}/api/upload`, { method: 'POST', body: firstForm });
    assert.equal(res1.status, 201);
    const data1 = await res1.json();
    assert.equal(data1.isReturning, false);
    assert.equal(data1.uploadedPhotos.length, 1);

    // Second visit with same name + passcode
    const secondForm = new FormData();
    secondForm.append('name', '  kabir  ');
    secondForm.append('passcode', '4242');
    secondForm.append('consent', 'true');
    secondForm.append('photos', new Blob([VALID_PNG], { type: 'image/png' }), 'visit2.png');

    const res2 = await fetch(`${baseUrl}/api/upload`, { method: 'POST', body: secondForm });
    assert.equal(res2.status, 201);
    const data2 = await res2.json();
    assert.equal(data2.isReturning, true);
    assert.equal(data2.visitor.visitCount, 2);
    assert.equal(data2.previousPhotos.length, 1);

    // Different passcode with same name should be a separate visitor
    const otherForm = new FormData();
    otherForm.append('name', 'Kabir');
    otherForm.append('passcode', '9999');
    otherForm.append('consent', 'true');
    otherForm.append('photos', new Blob([VALID_PNG], { type: 'image/png' }), 'other.png');

    const res3 = await fetch(`${baseUrl}/api/upload`, { method: 'POST', body: otherForm });
    assert.equal(res3.status, 201);
    const data3 = await res3.json();
    assert.equal(data3.isReturning, false);
  });

  it('handles concurrent uploads safely without data loss', async () => {
    const uploads = ['Neha', 'Vikram', 'Zara'].map((visitor) => {
      const fd = new FormData();
      fd.append('name', visitor);
      fd.append('consent', 'true');
      fd.append('photos', new Blob([VALID_PNG], { type: 'image/png' }), `${visitor}.png`);
      return fetch(`${baseUrl}/api/upload`, { method: 'POST', body: fd });
    });

    const responses = await Promise.all(uploads);
    for (const res of responses) {
      assert.equal(res.status, 201);
    }

    const listRes = await fetch(`${baseUrl}/api/slideshow/photos`);
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    const names = new Set(listData.photos.map((p) => p.visitorName));
    assert.ok(names.has('Neha'));
    assert.ok(names.has('Vikram'));
    assert.ok(names.has('Zara'));
  });

  it('revokes visitor consent and removes their photos from slideshow', async () => {
    const fd = new FormData();
    fd.append('name', 'Meera');
    fd.append('passcode', '7777');
    fd.append('consent', 'true');
    fd.append('photos', new Blob([VALID_PNG], { type: 'image/png' }), 'meera.png');

    const uploadRes = await fetch(`${baseUrl}/api/upload`, { method: 'POST', body: fd });
    const uploadData = await uploadRes.json();
    const visitorId = uploadData.visitor.id;

    const revokeRes = await fetch(`${baseUrl}/api/visitors/${visitorId}/revoke`, {
      method: 'POST',
    });
    assert.equal(revokeRes.status, 200);
    const revokeData = await revokeRes.json();
    assert.equal(revokeData.removedCount, 1);

    const listRes = await fetch(`${baseUrl}/api/slideshow/photos`);
    const listData = await listRes.json();
    assert.equal(
      listData.photos.some((p) => p.visitorId === visitorId),
      false
    );
  });
});
