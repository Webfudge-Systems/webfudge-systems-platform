'use strict';

/**
 * Nightly duplicate scan for companies (G25). Pure grouping in `findDuplicateGroups`; `runScan`
 * loads one org's leads, stores a report (api::crm-dedupe-report) and returns it. Nothing is merged
 * here: each group carries a merge suggestion that opens the existing merge page for a human.
 *
 * Match reasons: same GSTIN (high), same e-mail (high), same phone (high), same website domain (high),
 * same cleaned company name in the same city and state (high), very similar company name in the same city/state (medium).
 */

const crypto = require('node:crypto');
const { normalizeEmail, normalizePhone, companyKey } = require('../crm-dedupe');
const { domainOf } = require('./website');
const { normalizeGstin } = require('./gstin');

const LEAD_UID = 'api::lead-company.lead-company';
const REPORT_UID = 'api::crm-dedupe-report.crm-dedupe-report';
const DISMISS_KEY = 'crm_dedupe_dismissed';
const MAX_BLOCK = 150;
const SIMILARITY = 0.88;
const FILL_FIELDS = ['email', 'phone', 'website', 'address', 'city', 'state', 'zipCode', 'industry', 'employees', 'linkedIn', 'gstin', 'description'];

const bigrams = (s) => {
  const out = new Map();
  for (let i = 0; i < s.length - 1; i += 1) out.set(s.slice(i, i + 2), (out.get(s.slice(i, i + 2)) || 0) + 1);
  return out;
};

/** Dice coefficient on character bigrams, 0..1. */
function similarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const A = bigrams(a);
  const B = bigrams(b);
  let hit = 0;
  for (const [k, n] of A) hit += Math.min(n, B.get(k) || 0);
  return (2 * hit) / (a.length - 1 + (b.length - 1));
}

const filledCount = (r) => FILL_FIELDS.filter((f) => String(r[f] ?? '').trim()).length;

function groupId(ids) {
  return crypto.createHash('sha1').update([...ids].sort((a, b) => a - b).join(',')).digest('hex').slice(0, 12);
}

/**
 * @param {object[]} leads  { id, companyName, email, phone, website, gstin, city, state, createdAt, ... }
 * @returns {object[]} groups, biggest confidence first
 */
function findDuplicateGroups(leads, { dismissed = [] } = {}) {
  const parent = new Map(leads.map((l) => [l.id, l.id]));
  const find = (x) => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)));
      x = parent.get(x);
    }
    return x;
  };
  const edges = new Map(); // "a:b" -> Set(reason)
  const link = (a, b, reason) => {
    if (a === b) return;
    const [x, y] = a < b ? [a, b] : [b, a];
    const k = `${x}:${y}`;
    if (!edges.has(k)) edges.set(k, new Set());
    edges.get(k).add(reason);
    parent.set(find(x), find(y));
  };

  const exact = (label, keyOf) => {
    const seen = new Map();
    for (const l of leads) {
      const k = keyOf(l);
      if (!k) continue;
      if (seen.has(k)) link(seen.get(k), l.id, label);
      else seen.set(k, l.id);
    }
  };
  exact('same GSTIN', (l) => normalizeGstin(l.gstin) || null);
  exact('same email', (l) => normalizeEmail(l.email));
  exact('same phone', (l) => normalizePhone(l.phone));
  exact('same website', (l) => domainOf(l.website));
  exact('same company name', (l) => {
    const k = companyKey(l.companyName);
    return k ? `${k}|${String(l.city || '').trim().toLowerCase()}|${String(l.state || '').trim().toLowerCase()}` : null;
  });

  // Similar names: block by the first 4 letters of the cleaned name, same state or unknown state.
  const blocks = new Map();
  for (const l of leads) {
    const k = companyKey(l.companyName);
    if (!k || k.length < 5) continue;
    const b = k.slice(0, 4);
    if (!blocks.has(b)) blocks.set(b, []);
    if (blocks.get(b).length < MAX_BLOCK) blocks.get(b).push({ id: l.id, k, state: String(l.state || '').trim().toLowerCase() });
  }
  for (const list of blocks.values()) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        if (a.state && b.state && a.state !== b.state) continue;
        if (a.k !== b.k && similarity(a.k, b.k) >= SIMILARITY) link(a.id, b.id, 'similar company name');
      }
    }
  }

  const byRoot = new Map();
  const byId = new Map(leads.map((l) => [l.id, l]));
  for (const l of leads) {
    const r = find(l.id);
    if (!byRoot.has(r)) byRoot.set(r, []);
    byRoot.get(r).push(l.id);
  }
  const skip = new Set(dismissed);
  const groups = [];
  for (const ids of byRoot.values()) {
    if (ids.length < 2) continue;
    const id = groupId(ids);
    if (skip.has(id)) continue;
    const reasons = new Set();
    for (const [k, rs] of edges) {
      const [a, b] = k.split(':').map(Number);
      if (ids.includes(a) && ids.includes(b)) rs.forEach((r) => reasons.add(r));
    }
    const members = ids.map((i) => byId.get(i));
    // Keep the most complete record; ties go to the oldest.
    members.sort((a, b) => filledCount(b) - filledCount(a) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || a.id - b.id);
    const keep = members[0];
    const fill = {};
    for (const f of FILL_FIELDS) {
      if (String(keep[f] ?? '').trim()) continue;
      const donor = members.slice(1).find((m) => String(m[f] ?? '').trim());
      if (donor) fill[f] = { value: donor[f], fromId: donor.id };
    }
    const onlyFuzzy = reasons.size === 1 && reasons.has('similar company name');
    groups.push({
      id,
      confidence: onlyFuzzy ? 'medium' : 'high',
      reasons: [...reasons],
      keepId: keep.id,
      mergeIds: members.slice(1).map((m) => m.id),
      fill,
      records: members.map((m) => ({ id: m.id, companyName: m.companyName, email: m.email || null, phone: m.phone || null, website: m.website || null, city: m.city || null, status: m.status || null })),
      mergeUrl: `/sales/lead-companies/merge?keep=${keep.id}&merge=${members[1].id}`, // the merge page takes one pair at a time
    });
  }
  groups.sort((a, b) => (a.confidence === b.confidence ? b.records.length - a.records.length : a.confidence === 'high' ? -1 : 1));
  return groups;
}

async function dismissedIds(strapi, orgId) {
  const { getSetting } = require('../crm-org-settings');
  const v = await getSetting(strapi, orgId, DISMISS_KEY);
  return Array.isArray(v?.ids) ? v.ids : [];
}

async function dismissGroup(strapi, orgId, id) {
  const { setSetting } = require('../crm-org-settings');
  const ids = [...new Set([...(await dismissedIds(strapi, orgId)), String(id)])].slice(-2000);
  await setSetting(strapi, orgId, DISMISS_KEY, { ids });
  const report = await latestReport(strapi, orgId);
  if (report) await strapi.entityService.update(REPORT_UID, report.id, { data: { groups: (report.groups || []).filter((g) => g.id !== String(id)), groupCount: (report.groups || []).filter((g) => g.id !== String(id)).length } });
  return ids.length;
}

const todayIst = (now = new Date()) => new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);

async function latestReport(strapi, orgId) {
  const rows = await strapi.entityService.findMany(REPORT_UID, { filters: { organization: orgId }, sort: { createdAt: 'desc' }, limit: 1 });
  return rows[0] || null;
}

/** Scans one org and stores the report (one per org per day: a re-run replaces it). */
async function runScan(strapi, orgId, { trigger = 'nightly', now = new Date() } = {}) {
  const leads = await strapi.entityService.findMany(LEAD_UID, {
    filters: { organization: orgId },
    fields: ['id', 'companyName', 'email', 'phone', 'website', 'gstin', 'city', 'state', 'zipCode', 'address', 'industry', 'employees', 'linkedIn', 'description', 'status', 'createdAt'],
    limit: 50000,
  });
  const groups = findDuplicateGroups(leads, { dismissed: await dismissedIds(strapi, orgId) });
  const runDate = todayIst(now);
  const data = { organization: orgId, runDate, scanned: leads.length, groupCount: groups.length, groups, trigger };
  const [same] = await strapi.entityService.findMany(REPORT_UID, { filters: { organization: orgId, runDate }, limit: 1 });
  const row = same ? await strapi.entityService.update(REPORT_UID, same.id, { data }) : await strapi.entityService.create(REPORT_UID, { data });
  return row;
}

/** Cron: every SaaS org whose plan has crm.enrichment. */
async function runNightly(strapi) {
  const { hasFeature } = require('../saas-plans');
  const orgs = await strapi.db.query('api::organization.organization').findMany({ select: ['id'], limit: 10000 });
  const out = { orgs: 0, groups: 0, failed: 0 };
  for (const { id } of orgs) {
    try {
      if (!(await hasFeature(strapi, id, 'crm.enrichment'))) continue;
      const r = await runScan(strapi, id);
      out.orgs += 1;
      out.groups += r.groupCount || 0;
    } catch (e) {
      out.failed += 1;
      strapi.log.error(`[dedupe] org ${id}: ${e?.message || e}`);
    }
  }
  return out;
}

module.exports = { similarity, findDuplicateGroups, runScan, runNightly, latestReport, dismissGroup, dismissedIds };
