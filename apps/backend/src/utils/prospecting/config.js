'use strict';

/**
 * Find leads (Fudge Grow, SaaS only): switches, limits and the lead source. See docs/FIND_LEADS_PLAN.md.
 *
 * PROSPECTING_ENABLED=true          master switch (default off)
 * PROSPECTING_ORG_IDS=12,40         organizations that may use it; * = every organization (default none)
 * PROSPECTING_PROVIDER=mock|treg    default mock outside production, off in production
 * TREG_TOKEN=                       Treg team token, needed for treg
 * PROSPECTING_TOTAL_LIMIT_USD=10    hard lifetime spending limit for the whole platform
 */

const { isSaas } = require('../platform');

/** Leads created by Find leads. These people never contacted the customer, so nothing may message them automatically. */
const SOURCE = 'PROSPECTING';
const SOURCE_LABEL = 'Found by Fudge';
const FEATURE = 'crm.prospecting';
const UID = {
  prospect: 'api::crm-prospecting.prospect',
  search: 'api::crm-prospecting.lead-search',
  entry: 'api::crm-prospecting.lead-credit-entry',
  meter: 'api::crm-prospecting.lead-credit-meter',
  suppression: 'api::crm-prospecting.prospect-suppression',
};

/** Highest price accepted per provider call, in micro USD. Reserved before the call, settled after it. */
const MAX_COST = { companies: 30000, places: 20000, person: 20000, email: 30000 };
const LOOKUPS_PER_CREDIT = 3; // misses cost us money too, so lookups are capped as well as credits
const SEARCHES_PER_CREDIT = 2;
const RETENTION_DAYS = 90;
const PAGE_SIZE = 25;

const isProspectSource = (source) => String(source || '').trim().toUpperCase() === SOURCE;

function providerMode() {
  const v = String(process.env.PROSPECTING_PROVIDER || (process.env.NODE_ENV === 'production' ? 'off' : 'mock')).toLowerCase();
  if (v === 'treg') return process.env.TREG_TOKEN ? 'treg' : 'off';
  return v === 'mock' && process.env.NODE_ENV !== 'production' ? 'mock' : 'off';
}

function enabledFor(orgId) {
  if (!isSaas() || String(process.env.PROSPECTING_ENABLED).toLowerCase() !== 'true' || providerMode() === 'off') return false;
  const ids = String(process.env.PROSPECTING_ORG_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return ids.includes('*') || ids.includes(String(orgId));
}

function totalLimitMicro() {
  const raw = process.env.PROSPECTING_TOTAL_LIMIT_USD;
  const n = raw === undefined || raw === '' ? 10 : Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e6) : 0; // a typo must not mean "no limit"
}

class ProspectingError extends Error {
  constructor(message, code, status = 400, details = {}) {
    super(message);
    Object.assign(this, { code, status, details });
  }
}

module.exports = { SOURCE, SOURCE_LABEL, FEATURE, UID, MAX_COST, LOOKUPS_PER_CREDIT, SEARCHES_PER_CREDIT, RETENTION_DAYS, PAGE_SIZE, isProspectSource, providerMode, enabledFor, totalLimitMicro, ProspectingError };
