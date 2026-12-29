'use strict';

/**
 * PAN, Aadhaar, UAN, ESIC and bank details, encrypted with AES-256-GCM.
 * Key: PEOPLE_DATA_KEY (32 random bytes, base64: `openssl rand -base64 32`). Falls back to
 * CONNECT_CREDENTIALS_KEY; values written with either key stay readable while both are set.
 */
const crypto = require('node:crypto');

const FIELDS = {
  pan: { label: 'PAN', test: /^[A-Z]{5}\d{4}[A-Z]$/ },
  aadhaar: { label: 'Aadhaar', test: /^\d{12}$/ },
  uan: { label: 'UAN', test: /^\d{12}$/ },
  esic: { label: 'ESIC number', test: /^\d{10,17}$/ },
  bankAccount: { label: 'Bank account number', test: /^\d{6,18}$/ },
  bankIfsc: { label: 'IFSC', test: /^[A-Z]{4}0[A-Z0-9]{6}$/ },
  bankName: { label: 'Bank name', test: /^.{2,80}$/, plain: true },
};

const keys = () => [process.env.PEOPLE_DATA_KEY, process.env.CONNECT_CREDENTIALS_KEY].filter(Boolean).map((k) => Buffer.from(k, 'base64')).filter((k) => k.length === 32);
const isConfigured = () => keys().length > 0;

function encrypt(obj) {
  const [key] = keys();
  if (!key) throw Object.assign(new Error('PEOPLE_DATA_KEY is not set'), { code: 'ENCRYPTION_NOT_CONFIGURED' });
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return ['p1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}

function decrypt(payload) {
  if (!payload) return {};
  const [v, iv, tag, data] = String(payload).split('.');
  if (v === 'p1') {
    for (const key of keys()) {
      try {
        const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
        d.setAuthTag(Buffer.from(tag, 'base64url'));
        return JSON.parse(Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8'));
      } catch (_) { /* try the next key */ }
    }
  }
  throw Object.assign(new Error('Saved ID details cannot be read with the current key'), { code: 'DECRYPT_FAILED' });
}

const clean = (k, v) => { const s = String(v ?? '').trim(); return FIELDS[k].plain ? s : s.replace(/[\s-]/g, '').toUpperCase(); };
const mask = (obj) => Object.fromEntries(Object.entries(obj).filter(([k, v]) => FIELDS[k] && v).map(([k, v]) => [k, FIELDS[k].plain ? v : `••••${String(v).slice(-4)}`]));

module.exports = { FIELDS, isConfigured, encrypt, decrypt, clean, mask };
