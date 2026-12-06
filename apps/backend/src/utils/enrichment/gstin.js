'use strict';

/**
 * GSTIN validation + lookup adapter (G25).
 *
 *   GSTIN_PROVIDER=mock  (default outside production) deterministic fixtures, no network
 *   GSTIN_PROVIDER=http  GSTIN_API_URL (with {gstin}) [+ GSTIN_API_KEY sent as a Bearer token]; the host
 *                        must pass the SSRF guard. The response is mapped leniently (see mapProviderRow).
 *   GSTIN_PROVIDER=off   lookup disabled; only validation + state from the number
 *
 * Only the GSTIN number is sent to the provider. Nothing is guessed: unknown fields stay null.
 */

const { safeGet } = require('./safe-fetch');

const STATES = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana',
  '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland',
  '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
  '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat', '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh', '97': 'Other Territory', '99': 'Centre Jurisdiction',
};

const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const FORMAT = /^(\d{2})([A-Z]{5}\d{4}[A-Z])([1-9A-Z])Z([0-9A-Z])$/;

/** Check character for the first 14 characters of a GSTIN. */
function checksumChar(first14) {
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const v = CHARS.indexOf(first14[i]);
    const p = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

function normalizeGstin(v) {
  return String(v || '').replace(/[\s-]/g, '').toUpperCase();
}

/** { valid, gstin, stateCode, state, pan } — valid needs the format, a known state code and the check character. */
function parseGstin(raw) {
  const gstin = normalizeGstin(raw);
  const m = gstin.match(FORMAT);
  if (!m) return { valid: false, gstin, reason: 'A GSTIN has 15 characters, like 27ABCDE1234F1Z5.' };
  if (!STATES[m[1]]) return { valid: false, gstin, reason: `Unknown state code ${m[1]}.` };
  if (checksumChar(gstin.slice(0, 14)) !== gstin[14]) return { valid: false, gstin, reason: 'The check character does not match: re-check the number.' };
  return { valid: true, gstin, stateCode: m[1], state: STATES[m[1]], pan: m[2] };
}

const PROVIDER = () => String(process.env.GSTIN_PROVIDER || (process.env.NODE_ENV === 'production' ? 'off' : 'mock')).toLowerCase();

function titleCase(s) {
  return String(s || '').toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** Deterministic fixture, derived from the PAN part, so dev and tests need no network. */
function mockLookup(parsed) {
  const word = titleCase(parsed.pan.slice(0, 5));
  return {
    legalName: `${word} Traders Private Limited`,
    tradeName: `${word} Traders`,
    address: `Plot 12, Industrial Area, ${parsed.state}`,
    city: { '27': 'Mumbai', '29': 'Bengaluru', '07': 'New Delhi', '24': 'Ahmedabad', '33': 'Chennai' }[parsed.stateCode] || null,
    pincode: '400001',
    status: 'Active',
    constitution: 'Private Limited Company',
    registeredOn: '2018-07-01',
  };
}

/** Maps the usual GSP / GST-portal shapes to one record; unknown shapes give nulls. */
function mapProviderRow(body) {
  const r = body?.data || body?.taxpayerInfo || body || {};
  const adr = r.pradr?.adr || r.address || null;
  const addr = r.pradr?.addr || {};
  return {
    legalName: r.lgnm || r.legalName || null,
    tradeName: r.tradeNam || r.tradeName || null,
    address: typeof adr === 'string' ? adr : [addr.bno, addr.bnm, addr.st, addr.loc].filter(Boolean).join(', ') || null,
    city: addr.dst || addr.loc || r.city || null,
    pincode: addr.pncd || r.pincode || null,
    status: r.sts || r.status || null,
    constitution: r.ctb || r.constitution || null,
    registeredOn: r.rgdt || r.registeredOn || null,
  };
}

async function httpLookup(parsed, deps) {
  const tpl = process.env.GSTIN_API_URL;
  if (!tpl || !tpl.includes('{gstin}')) {
    const err = new Error('GSTIN_API_URL is not configured.');
    err.code = 'GSTIN_PROVIDER_NOT_CONFIGURED';
    throw err;
  }
  const res = await safeGet(tpl.replace('{gstin}', encodeURIComponent(parsed.gstin)), {
    ...deps,
    headers: process.env.GSTIN_API_KEY ? { Authorization: `Bearer ${process.env.GSTIN_API_KEY}` } : {},
  });
  if (res.status === 404) return null;
  if (res.status !== 200) {
    const err = new Error(`GSTIN provider answered ${res.status}.`);
    err.code = 'GSTIN_PROVIDER_FAILED';
    throw err;
  }
  try {
    return mapProviderRow(JSON.parse(res.text));
  } catch {
    const err = new Error('GSTIN provider returned something that is not JSON.');
    err.code = 'GSTIN_PROVIDER_FAILED';
    throw err;
  }
}

/**
 * Looks a GSTIN up. Returns { valid, ... } where, for a valid number, `details` holds what the
 * registry said (or null) and `fields` is the CRM-ready patch (companyName, address, city, state, zipCode, gstin).
 * `deps` = { fetch, lookup } for tests.
 */
async function lookupGstin(raw, deps = {}) {
  const parsed = parseGstin(raw);
  if (!parsed.valid) return parsed;
  const mode = PROVIDER();
  let details = null;
  let source = 'none';
  if (mode === 'mock') {
    details = mockLookup(parsed);
    source = 'mock';
  } else if (mode === 'http') {
    details = await httpLookup(parsed, deps);
    source = 'gstin-provider';
  }
  const fields = { gstin: parsed.gstin, state: parsed.state };
  if (details) {
    const name = details.legalName || details.tradeName;
    if (name) fields.companyName = name;
    if (details.address) fields.address = details.address;
    if (details.city) fields.city = details.city;
    if (details.pincode) fields.zipCode = String(details.pincode);
  }
  return { valid: true, gstin: parsed.gstin, stateCode: parsed.stateCode, state: parsed.state, pan: parsed.pan, source, details, fields };
}

module.exports = { STATES, checksumChar, normalizeGstin, parseGstin, lookupGstin, mapProviderRow, mockLookup };
