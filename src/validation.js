const ALLOWED_TYPES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

/**
 * Verifies the file buffer's magic bytes match the claimed image MIME type
 * so spoofed extensions (e.g. .html or .exe renamed to .jpg) are rejected.
 */
function hasValidImageSignature(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return false;
  }

  switch (mimeType) {
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png':
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case 'image/gif': {
      const header = buffer.subarray(0, 6).toString('ascii');
      return header === 'GIF87a' || header === 'GIF89a';
    }
    case 'image/webp': {
      const riff = buffer.subarray(0, 4).toString('ascii');
      const webp = buffer.subarray(8, 12).toString('ascii');
      return riff === 'RIFF' && webp === 'WEBP';
    }
    default:
      return false;
  }
}

function validateVisitorInput({ name, passcode, consent }) {
  const cleanName = String(name || '').trim();
  if (cleanName.length < 2 || cleanName.length > 60) {
    return { valid: false, error: 'Visitor name must be between 2 and 60 characters.' };
  }

  const cleanPasscode = String(passcode || '').trim();
  if (cleanPasscode.length > 40) {
    return { valid: false, error: 'Passcode or email must be 40 characters or fewer.' };
  }

  const hasConsent = consent === true || consent === 'true' || consent === 'on';
  if (!hasConsent) {
    return {
      valid: false,
      error: 'Public display consent is required before uploading photos.',
    };
  }

  return { valid: true, cleanName, cleanPasscode };
}

module.exports = {
  ALLOWED_TYPES,
  hasValidImageSignature,
  validateVisitorInput,
};
