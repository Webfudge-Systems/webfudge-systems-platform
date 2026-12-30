'use strict';

/**
 * Find leads (Fudge Grow, SaaS only): switches, limits and the lead source. See docs/FIND_LEADS_PLAN.md.
 *
 * TREG_TOKEN=                       Treg team token. Setting it switches Find leads on for every organization;
 *                                   the plan decides who can use it (FEATURES and PLAN_LIMITS in saas-plans.js)
 * PROSPECTING_ENABLED=false         switches it off without removing the token
 * PROSPECTING_PROVIDER=mock         invented data even with a token; ignored in production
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
const BOUGHT_LOOKUPS_PER_CREDIT = 10; // bought credits never reset, so they allow more misses
const RETENTION_DAYS = 90;
const PAGE_SIZE = 25;
const DETAILED_PAGE_SIZE = 15; // the detailed source costs $0.0018 a company: 15 stay under MAX_COST.companies

const isProspectSource = (source) => String(source || '').trim().toUpperCase() === SOURCE;

/** 'treg' (live data, costs money), 'mock' (invented data, never in production) or 'off'. */
function providerMode() {
  const production = process.env.NODE_ENV === 'production';
  if (!isSaas() || String(process.env.PROSPECTING_ENABLED).toLowerCase() === 'false') return 'off';
  if (!production && String(process.env.PROSPECTING_PROVIDER).toLowerCase() === 'mock') return 'mock';
  if (String(process.env.TREG_TOKEN || '').trim()) return 'treg';
  return production ? 'off' : 'mock';
}

const isEnabled = () => providerMode() !== 'off';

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

module.exports = { SOURCE, SOURCE_LABEL, FEATURE, UID, MAX_COST, LOOKUPS_PER_CREDIT, SEARCHES_PER_CREDIT, BOUGHT_LOOKUPS_PER_CREDIT, RETENTION_DAYS, PAGE_SIZE, DETAILED_PAGE_SIZE, isProspectSource, providerMode, isEnabled, totalLimitMicro, ProspectingError };
