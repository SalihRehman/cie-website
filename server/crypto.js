/**
 * AES-256-GCM encryption for OAuth tokens at rest.
 *
 * ENCRYPTION_KEY must be 32 random bytes as 64 hex characters:
 *   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
 *
 * Ciphertext format (one string, safe for a TEXT column):
 *   v1:<iv base64>:<auth tag base64>:<ciphertext base64>
 *
 * A fresh 96-bit IV is generated for every encryption. The GCM auth tag makes
 * tampered or wrong-key ciphertext fail loudly instead of decrypting to junk.
 */
const crypto = require('crypto');
const { HttpError } = require('./lib/http');

const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;

function isEncryptionConfigured() {
  return /^[0-9a-fA-F]{64}$/.test(process.env.ENCRYPTION_KEY || '');
}

function getKey() {
  if (!isEncryptionConfigured()) {
    throw new HttpError(
      503,
      'ENCRYPTION_KEY is missing or invalid. Set a 64-character hex value (32 bytes) in .env before connecting accounts.'
    );
  }
  return Buffer.from(process.env.ENCRYPTION_KEY, 'hex');
}

/** Encrypt a string. Returns null for null/undefined/empty input. */
function encrypt(plaintext) {
  if (plaintext === null || plaintext === undefined || plaintext === '') return null;
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join(':');
}

/** Decrypt a value produced by encrypt(). Returns null for null input. */
function decrypt(payload) {
  if (payload === null || payload === undefined || payload === '') return null;
  const parts = String(payload).split(':');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Unrecognized ciphertext format.');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  try {
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  } catch (err) {
    // Never include the payload in the message.
    throw new Error('Token decryption failed (wrong ENCRYPTION_KEY or corrupted value).');
  }
}

module.exports = { encrypt, decrypt, isEncryptionConfigured };
