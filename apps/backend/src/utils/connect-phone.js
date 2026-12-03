'use strict';

/** Connect (C2): phone → E.164 and the other identifiers used to match Grow contacts. */
const DIAL = { IN: '91', US: '1', CA: '1', GB: '44', AE: '971', SA: '966', SG: '65', AU: '61', DE: '49', FR: '33', ID: '62', BD: '880', PK: '92', LK: '94', NP: '977', ZA: '27', NG: '234', BR: '55', MX: '52' };

/** @returns {string|null} "+919876543210" or null when it cannot be a phone number */
function normalizePhone(input, defaultCountry = 'IN') {
  if (input == null) return null;
  let s = String(input).trim().replace(/[^\d+]/g, '');
  if (!s) return null;
  const cc = DIAL[String(defaultCountry || 'IN').toUpperCase()] || '91';
  let digits;
  if (s.startsWith('+')) digits = s.slice(1);
  else if (s.startsWith('00')) digits = s.slice(2);
  else if (s.startsWith('0')) digits = cc + s.slice(1).replace(/^0+/, '');
  else if (s.length === 10 || s.length < 10) digits = cc + s;
  else digits = s; // already includes the country code (WhatsApp sends "919876543210")
  digits = digits.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15 || digits.startsWith('0')) return null;
  return `+${digits}`;
}

const normalizeEmail = (v) => {
  const s = String(v ?? '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
};

module.exports = { normalizePhone, normalizeEmail, DIAL };
