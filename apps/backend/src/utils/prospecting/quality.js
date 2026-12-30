'use strict';

/** Find leads: pure rules that turn provider rows into records we trust, and reject the rest. No I/O. */

const { normalizeEmail, normalizePhone, companyKey } = require('../crm-dedupe');
const { domainOf } = require('../enrichment/website');
const { sizeBand } = require('../enrichment/linkedin');
const { cityNames, wordForms, fundingRange } = require('./filters');

const str = (v, max = 255) => (v == null || typeof v === 'object' ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, max));
const first = (...vals) => vals.map((v) => str(v, 600)).find(Boolean) || '';
const lower = (v) => str(v).toLowerCase();

/** Hosts many businesses share: a page there is not the company's own domain. */
const SHARED_HOSTS = ['facebook.com', 'instagram.com', 'linkedin.com', 'twitter.com', 'x.com', 'youtube.com', 'google.com', 'goo.gl', 'g.page', 'wa.me', 'whatsapp.com', 'linktr.ee', 'justdial.com', 'indiamart.com', 'tradeindia.com', 'sulekha.com', 'houzz.in', 'houzz.com', 'wixsite.com', 'blogspot.com', 'wordpress.com', 'business.site', 'negocio.site', 'godaddysites.com', 'weebly.com', 'netlify.app', 'vercel.app', 'github.io', 'myshopify.com', 'gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com'];
const underHost = (host, parent) => host === parent || host.endsWith(`.${parent}`);

/** The company's own domain, or null for no website / a page on a shared site. */
function companyDomain(website) {
  const host = domainOf(website);
  return host && !SHARED_HOSTS.some((h) => underHost(host, h)) ? host : null;
}

const sameDomain = (a, b) => Boolean(a && b && (underHost(a, b) || underHost(b, a)));

const whole = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);

const IN = new Set(['in', 'ind', 'india']);

/** One provider row (LeadOcean, AI Ark, Dropleads, or a flat shape) → our company fields, or null when unusable. */
function normalizeCompany(row = {}) {
  const c = row.company_data || row;
  const s = c.summary && typeof c.summary === 'object' ? c.summary : {};
  const addr = c.company_primary_address || c.location?.headquarter || c.headquarters || (typeof c.location === 'object' && c.location) || {};
  const name = first(c.company_name, s.name, c.name, c.title);
  if (!name) return null;
  const country = lower(addr.country_code || addr.country || c.country);
  if (country && !IN.has(country)) return null;
  const website = first(c.company_web_address?.url, c.link?.website, c.website, c.websiteUrl, c.company_domain, c.link?.domain, c.domain, c.url);
  const industry = first(c.company_industries?.[0]?.name3, s.industry, Array.isArray(c.industry) ? c.industry[0] : c.industry);
  const staff = c.company_employees || {};
  return {
    kind: 'company',
    name: name.slice(0, 200),
    website: website.slice(0, 250) || null,
    domain: companyDomain(website),
    phone: normalizePhone(first(c.contact?.phone?.sanitized, typeof c.phone === 'string' ? c.phone : '')),
    city: first(addr.city, c.city).slice(0, 100) || null,
    state: first(addr.state, addr.region, c.state).slice(0, 100) || null,
    address: first(addr.raw_address, addr.address).slice(0, 300) || null,
    industry: industry.slice(0, 120) || null,
    employees: sizeBand(staff.number_of_employees_code || staff.number_of_employees || s.staff?.total || c.employee_count || c.employees),
    description: first(c.company_description, s.overview, s.description, c.description).slice(0, 400) || null,
    linkedIn: first(c.company_social_links?.linkedin?.url, c.link?.linkedin, c.linkedin_url, c.linkedinUrl).slice(0, 250) || null,
    placeId: null,
    totalFunding: whole(c.totalFunding),
    foundedYear: whole(c.foundedYear),
  };
}

/** One Google Maps row → our fields. Closed places and places outside India are dropped. */
function normalizePlace(row = {}) {
  const info = row.address_info || {};
  const name = first(row.name, row.title);
  const country = lower(row.country || info.country_code);
  if (!name || (country && !IN.has(country)) || /closed/i.test(str(row.business_status))) return null;
  const link = first(row.website, row.domain, row.url);
  const website = domainOf(link) && !underHost(domainOf(link), 'google.com') ? link : '';
  const phone = normalizePhone(first(row.phone));
  const domain = companyDomain(website);
  if (!phone && !domain) return null; // nothing to reach them on
  return {
    kind: 'place',
    name: name.slice(0, 200),
    website: website.slice(0, 250) || null,
    domain,
    phone,
    city: first(row.city, info.city).slice(0, 100) || null,
    state: first(row.region, info.region).slice(0, 100) || null,
    address: first(row.address).slice(0, 300) || null,
    industry: first(row.category).slice(0, 120) || null,
    employees: null,
    description: null,
    linkedIn: null,
    placeId: first(row.place_id, row.cid).slice(0, 120) || null,
  };
}

/** Same company → same key, so a second search reuses the record. */
function dedupeKey(c) {
  if (c.domain) return `d:${c.domain}`;
  if (c.placeId) return `p:${c.placeId}`;
  return `n:${companyKey(c.name) || lower(c.name)}|${lower(c.city)}`;
}

/** Funding, year, city and left-out words are checked again here: the source has ignored filters without saying so. */
function matchesDetailed(row, c, { funding, foundedFrom, foundedTo, exclude, city }) {
  const money = fundingRange(funding);
  if (money && !(c.totalFunding >= money.min && c.totalFunding <= (money.max || Infinity))) return false;
  if (foundedFrom && !(c.foundedYear >= foundedFrom)) return false;
  if (foundedTo && !(c.foundedYear && c.foundedYear <= foundedTo)) return false;
  if (city && c.city && !cityNames(city).some((n) => lower(c.city).includes(lower(n)))) return false;
  if (!exclude?.length) return true;
  const banned = new Set(exclude.flatMap(wordForms));
  return ![c.industry, ...String(row.keywords || '').split(',')].some((t) => banned.has(lower(t)));
}

/** Drops unusable rows, rows in another state, and repeats (for places also listings that share one phone number). */
function cleanResults(rows, filters) {
  const { mode, state } = filters;
  const seen = new Set();
  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const c = mode === 'places' ? normalizePlace(row) : normalizeCompany(row);
    if (!c) continue;
    if (state && c.state && lower(c.state) !== lower(state) && c.state.length > 3) continue; // "MH" style codes are kept
    if (filters.detailed && !matchesDetailed(row, c, filters)) continue;
    const key = dedupeKey(c);
    const phoneKey = mode === 'places' && c.phone ? `t:${c.phone}` : key;
    if (seen.has(key) || seen.has(phoneKey)) continue;
    seen.add(key).add(phoneKey);
    out.push({ ...c, key });
  }
  return out;
}

const ignored = (treg, name) => Array.isArray(treg?.ignored_filters) && treg.ignored_filters.some((f) => String(f?.name || f?.filter || f) === name);

/** Lower is better. Only people who can plausibly decide are accepted. */
const TITLE_RANK = [
  /\b(co-?founder|founder|owner|proprietor|ceo|chief executive|managing director|managing partner)\b/i,
  /\b(partner|president|chief|c[a-z]o|director|vice president|vp)\b/i,
  /\b(head|general manager|principal)\b/i,
];
const NOT_DECIDER = /\b(assistant|intern|trainee|executive assistant|secretary|ex-|former|student)\b/i;
function titleRank(title) {
  const t = str(title);
  if (!t || NOT_DECIDER.test(t)) return -1;
  return TITLE_RANK.findIndex((re) => re.test(t));
}

/**
 * The best person among provider rows, or null. A row is refused when we cannot tie it to this company:
 * the provider ignored the company filter, the row names another domain, or names no matching company at all.
 */
function pickPerson(rows, company, treg = {}) {
  if (ignored(treg, 'company_domain')) return null;
  const wanted = companyKey(company.name);
  const good = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const name = first(r.name, r.full_name, [r.first_name, r.last_name].filter(Boolean).join(' ')).slice(0, 120);
    const title = first(r.title, r.current_title).slice(0, 160);
    const rank = titleRank(title);
    if (name.split(' ').length < 2 || rank < 0) continue;
    if (wanted && companyKey(name) === wanted) continue; // the company listed as a person
    const rowDomain = domainOf(r.company_domain || r.current_employer_website);
    const rowCompany = companyKey(r.company || r.company_name || r.current_employer);
    if (rowDomain ? !sameDomain(rowDomain, company.domain) : !(rowCompany && wanted && rowCompany === wanted)) continue;
    const link = first(r.profile_url, r.linkedin_url).slice(0, 250);
    good.push({ name, title, linkedIn: /^https:\/\/([a-z]+\.)?linkedin\.com\/in\//i.test(link) ? link : null, rank });
  }
  good.sort((a, b) => a.rank - b.rank);
  if (!good[0]) return null;
  const { rank, ...person } = good[0]; // eslint-disable-line no-unused-vars
  return person;
}

/** A confirmed work email at the company's own domain, or null. */
function acceptEmail(output, company, treg = {}) {
  const email = normalizeEmail(output?.email);
  if (!email || !sameDomain(email.split('@')[1], company.domain) || treg.domain_match === false) return null;
  const v = treg.verification || {};
  return v.checked !== false && String(v.verdict || '').toLowerCase() === 'valid' ? email : null;
}

module.exports = { SHARED_HOSTS, companyDomain, sameDomain, normalizeCompany, normalizePlace, dedupeKey, cleanResults, titleRank, pickPerson, acceptEmail };
