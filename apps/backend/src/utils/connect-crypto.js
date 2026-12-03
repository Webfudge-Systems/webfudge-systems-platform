'use strict';

/**
 * Connect (C2): AES-256-GCM encryption for channel credentials (provider keys, tokens).
 * Key: CONNECT_CREDENTIALS_KEY = 32 random bytes, base64 (`openssl rand -base64 32`).
 * Stored form: "v1.<iv>.<tag>.<ciphertext>" (base64url). Decrypted values never leave the server:
 * APIs return only maskCredentials() output.
 */
const crypto = require('node:crypto');

const VERSION = 'v1';

function getKey() {
  const raw = process.env.CONNECT_CREDENTIALS_KEY;
  if (!raw) throw new Error('CONNECT_CREDENTIALS_KEY is not set');
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error('CONNECT_CREDENTIALS_KEY must be 32 bytes, base64 encoded');
  return key;
}

function encryptCredentials(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(obj ?? {}), 'utf8'), cipher.final()]);
  return [VERSION, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), enc.toString('base64url')].join('.');
}

function decryptCredentials(payload) {
  const [v, iv, tag, data] = String(payload || '').split('.');
  if (v !== VERSION || !iv || !tag || !data) throw new Error('Unrecognised credentials payload');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  const out = Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]);
  return JSON.parse(out.toString('utf8'));
}

/** Field names + a "••••1234" hint (last 4 chars, only when the value is long enough). Safe to return. */
function maskCredentials(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj || {})) {
    const s = v == null ? '' : String(v);
    fields[k] = s.length >= 12 ? `••••${s.slice(-4)}` : s ? '••••' : '';
  }
  return fields;
}

module.exports = { encryptCredentials, decryptCredentials, maskCredentials };
