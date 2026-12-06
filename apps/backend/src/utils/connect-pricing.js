'use strict';

/**
 * Fudge Connect WhatsApp message price table (C18). All amounts are PAISE per message, GST excluded
 * (GST is added on wallet top-ups, see connect-wallet-topup.js).
 *
 * !! TO CONFIRM against the Gupshup rate card !!
 * Final price per message = Meta conversation fee + Gupshup fee + Webfudge margin (+ GST on the top-up).
 * The defaults below are PLACEHOLDERS for development. No Gupshup contract or rate card exists yet, so
 * they must not be shown to customers as final prices. The UI labels them "estimate".
 * Each organization can override a rate (wallet.rateOverridesPaise), e.g. for negotiated deals.
 */

const CATEGORIES = ['marketing', 'utility', 'authentication', 'service'];

const DEFAULT_RATES_PAISE = {
  marketing: 110, // TO CONFIRM against the Gupshup rate card
  utility: 35, // TO CONFIRM against the Gupshup rate card
  authentication: 35, // TO CONFIRM against the Gupshup rate card
  service: 0, // TO CONFIRM: replies inside the 24h customer service window are free on Meta today
};

const RATES_CONFIRMED = false;

const nonNegInt = (v) => Number.isInteger(v) && v >= 0;

/** Default rates with the organization's overrides applied. Bad overrides are ignored. */
function resolveRates(overrides) {
  const rates = { ...DEFAULT_RATES_PAISE };
  for (const c of CATEGORIES) if (overrides && nonNegInt(overrides[c])) rates[c] = overrides[c];
  return rates;
}

/** Paise for `count` messages of `category`. Unknown categories are priced as marketing (the dearest). */
function priceFor(category, count = 1, overrides) {
  const rates = resolveRates(overrides);
  const key = CATEGORIES.includes(category) ? category : 'marketing';
  const n = Math.max(0, Math.floor(Number(count) || 0));
  return rates[key] * n;
}

const topupLimits = () => ({
  minPaise: Number(process.env.CONNECT_WALLET_TOPUP_MIN_PAISE) || 50000, // ₹500
  maxPaise: Number(process.env.CONNECT_WALLET_TOPUP_MAX_PAISE) || 5000000, // ₹50,000
});

module.exports = { CATEGORIES, DEFAULT_RATES_PAISE, RATES_CONFIRMED, resolveRates, priceFor, topupLimits };
