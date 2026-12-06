'use strict';

/**
 * Fudge Grow data enrichment agent (ticket G25), on the P5 AI foundation.
 *
 * For one company: GSTIN lookup (legal name, address, state), website read (+ AI reading of its text for
 * industry / size / description, metered credits), LinkedIn link and size (manual paste or a licensed
 * provider; LinkedIn is never scraped). Results are SUGGESTIONS stored on the record (`enrichment` JSON)
 * until a rep accepts (optionally edited) or dismisses each one. Accepting runs the agent action
 * `grow.enrichment.apply`: permission-checked, logged in the activity feed, undoable in one click.
 * Only fields where the suggestion differs from the record are proposed; filled fields show their current value.
 */

const { renderTemplate, generateObject, AiError } = require('@webfudge/ai');
require('./template'); // registers grow.enrich_company
const { lookupGstin, parseGstin } = require('./gstin');
const { fetchWebsite, normalizeWebsite } = require('./website');
const { lookupLinkedIn, parseLinkedInUrl, sizeBand, SIZE_BANDS } = require('./linkedin');

const LEAD_UID = 'api::lead-company.lead-company';
const ACTION_KEY = 'grow.enrichment.apply';
const FEATURE = 'grow.enrich_company';
const FIELDS = ['companyName', 'gstin', 'address', 'city', 'state', 'zipCode', 'website', 'linkedIn', 'employees', 'industry', 'description'];
const LABELS = { companyName: 'Legal name', gstin: 'GSTIN', address: 'Address', city: 'City', state: 'State', zipCode: 'PIN code', website: 'Website', linkedIn: 'LinkedIn', employees: 'Company size', industry: 'Industry', description: 'About' };
const MAX = { companyName: 200, gstin: 15, address: 300, city: 100, state: 100, zipCode: 12, website: 300, linkedIn: 300, employees: 20, industry: 120, description: 600 };

const relId = (v) => (v && typeof v === 'object' ? v.id ?? null : v ?? null);
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : v == null ? '' : String(v).trim().slice(0, max));
const notFound = () => new AiError('Record not found.', { code: 'AI_SUBJECT_NOT_FOUND', status: 404 });
const badRequest = (m) => new AiError(m, { code: 'AI_BAD_REQUEST', status: 400 });

// ---------- pure helpers ----------

/** Candidate values by source → the suggestions that differ from the record. */
function buildSuggestions(current, candidates) {
  const out = {};
  for (const [field, c] of Object.entries(candidates)) {
    if (!FIELDS.includes(field) || !c) continue;
    const value = str(c.value, MAX[field]);
    if (!value) continue;
    const have = str(current[field], MAX[field]);
    if (have && have.toLowerCase() === value.toLowerCase()) continue;
    out[field] = { value, source: c.source, evidence: c.evidence || null, current: have || null, status: 'pending', actionId: null };
  }
  return out;
}

/** Edits from the rep → only valid, bounded values for known fields. */
function cleanValues(values = {}) {
  const out = {};
  for (const f of FIELDS) {
    if (values[f] == null) continue;
    let v = str(values[f], MAX[f]);
    if (!v) continue;
    if (f === 'gstin') {
      const p = parseGstin(v);
      if (!p.valid) continue;
      v = p.gstin;
    }
    if (f === 'website') {
      v = normalizeWebsite(v);
      if (!v) continue;
    }
    if (f === 'linkedIn') {
      const l = parseLinkedInUrl(v);
      if (!l) continue;
      v = l.url;
    }
    if (f === 'employees') {
      v = sizeBand(v);
      if (!v) continue;
    }
    out[f] = v;
  }
  return out;
}

// ---------- records ----------

async function loadLead(strapi, orgId, id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return null;
  const row = await strapi.entityService.findOne(LEAD_UID, n, { populate: { organization: { fields: ['id'] }, assignedTo: { fields: ['id'] } } });
  if (!row || String(relId(row.organization)) !== String(orgId)) return null;
  return row;
}

async function saveEnrichment(strapi, id, enrichment) {
  await strapi.db.query(LEAD_UID).update({ where: { id }, data: { enrichment } });
  return enrichment;
}

function markFields(enrichment, keys, status, actionId) {
  if (!enrichment?.fields) return enrichment;
  const fields = { ...enrichment.fields };
  for (const k of keys) if (fields[k]) fields[k] = { ...fields[k], status, actionId: actionId ?? fields[k].actionId ?? null };
  return { ...enrichment, fields };
}

// ---------- flows ----------

/**
 * Looks the company up and stores suggestions.
 * input: { gstin?, website?, linkedin?: { url?, size?, industry? } } — missing values fall back to the record's own.
 * deps: { fetch, lookup } for tests. AI is used only when `aiEnabled`; if credits run out the rest still returns.
 */
async function runEnrichment(strapi, { orgId, userId = null, leadId, input = {}, aiEnabled = true, deps = {} }) {
  const lead = await loadLead(strapi, orgId, leadId);
  if (!lead) throw notFound();

  const candidates = {};
  const sources = {};
  const warnings = [];

  const gstinRaw = input.gstin || lead.gstin;
  if (gstinRaw) {
    const g = await lookupGstin(gstinRaw, deps).catch((e) => ({ valid: true, error: e }));
    if (g.error) warnings.push({ source: 'gstin', message: 'The GSTIN lookup service did not answer. Try again later.' });
    else if (!g.valid) throw badRequest(g.reason);
    else {
      sources.gstin = g.source;
      candidates.gstin = { value: g.gstin, source: 'gstin' };
      for (const [k, v] of Object.entries(g.fields)) if (k !== 'gstin') candidates[k] = { value: v, source: 'gstin', evidence: k === 'state' ? `State code ${g.stateCode} in the GSTIN` : null };
    }
  }

  const siteUrl = normalizeWebsite(input.website || lead.website);
  if (input.website && !siteUrl) warnings.push({ source: 'website', message: 'That does not look like a website address.' });
  let site = null;
  if (siteUrl) {
    try {
      site = await fetchWebsite(siteUrl, deps);
      sources.website = site.ok ? 'website' : `unreachable (${site.status})`;
      if (!site.ok) warnings.push({ source: 'website', message: `The website answered ${site.status}.` });
    } catch (e) {
      sources.website = 'blocked';
      warnings.push({ source: 'website', message: e.code === 'URL_BLOCKED' ? 'That website address is not allowed (private or internal).' : 'Could not read the website.' });
    }
    if (!lead.website && siteUrl) candidates.website = { value: siteUrl, source: 'input' };
  }
  if (site?.ok) {
    if (site.linkedin && !input.linkedin?.url) candidates.linkedIn = { value: site.linkedin, source: 'website', evidence: 'Linked from the company website' };
    if (site.description) candidates.description = { value: site.description, source: 'website', evidence: 'Website description' };
    if (aiEnabled && site.text) {
      try {
        const ai = require('../ai');
        const t = renderTemplate(FEATURE, { company: { name: lead.companyName }, website: site });
        const out = await generateObject(ai.clientFor(strapi, null, { orgId, userId }), { ...t, feature: FEATURE, metadata: { subjectType: 'lead_company', subjectId: lead.id } });
        const o = out.object || {};
        sources.ai = out.model || 'ai';
        if (o.industry) candidates.industry = { value: o.industry, source: 'ai', evidence: 'Read from the website text' };
        if (o.sizeBand && SIZE_BANDS.includes(o.sizeBand)) candidates.employees = { value: o.sizeBand, source: 'ai', evidence: 'Stated on the website' };
        if (o.description) candidates.description = { value: o.description, source: 'ai', evidence: 'Summarised from the website' };
      } catch (e) {
        if (e instanceof AiError || e?.code) warnings.push({ source: 'ai', message: e.code === 'AI_CREDITS_EXHAUSTED' ? 'Out of AI credits: website text was not read by AI.' : 'AI could not read the website text.' });
        else throw e;
      }
    }
  }

  const li = input.linkedin || (lead.linkedIn ? { url: lead.linkedIn } : null);
  if (li && (li.url || li.size || li.industry)) {
    if (li.url && !parseLinkedInUrl(li.url)) warnings.push({ source: 'linkedin', message: 'Only linkedin.com/company/… links are accepted.' });
    else {
      const r = await lookupLinkedIn(li, deps).catch(() => null);
      if (r) {
        sources.linkedin = r.source;
        if (r.url) candidates.linkedIn = { value: r.url, source: 'linkedin', evidence: r.source === 'manual' ? 'Pasted by you' : null };
        if (r.size) candidates.employees = { value: r.size, source: 'linkedin', evidence: r.source === 'manual' ? 'Pasted by you' : 'LinkedIn data provider' };
        if (r.industry) candidates.industry = { value: r.industry, source: 'linkedin', evidence: r.source === 'manual' ? 'Pasted by you' : 'LinkedIn data provider' };
      }
    }
  }

  const fields = buildSuggestions(lead, candidates);
  const enrichment = { generatedAt: new Date().toISOString(), sources, warnings, fields };
  await saveEnrichment(strapi, lead.id, enrichment);
  return { enrichment, empty: Object.keys(fields).length === 0 };
}

/** { key: overrides } — an empty object accepts the suggestion as is. Runs as one undoable agent action. */
async function applyEnrichment(strapi, { orgId, actor, leadId, fields = {} }) {
  const lead = await loadLead(strapi, orgId, leadId);
  if (!lead) throw notFound();
  const stored = lead.enrichment?.fields || {};
  const keys = Object.keys(fields).filter((k) => FIELDS.includes(k));
  if (!keys.length) throw badRequest('Pick at least one suggestion to apply.');
  const raw = {};
  for (const k of keys) raw[k] = fields[k]?.value ?? stored[k]?.value;
  const values = cleanValues(raw);
  if (!Object.keys(values).length) throw badRequest('Nothing valid to apply.');

  const record = await require('../ai/actions').getActionRunner(strapi).propose({
    key: ACTION_KEY,
    actor,
    orgId,
    input: { leadId: lead.id, values },
    feature: FEATURE,
    subject: { type: 'lead_company', id: lead.id },
  });
  if (record.status === 'failed') throw badRequest(record.error?.message || record.error || 'Could not apply.');
  const fresh = await loadLead(strapi, orgId, lead.id);
  return { actionId: record.id, undoable: record.undoable, status: record.status, applied: Object.keys(values), enrichment: fresh?.enrichment || null };
}

async function dismissEnrichment(strapi, { orgId, leadId, field }) {
  const lead = await loadLead(strapi, orgId, leadId);
  if (!lead) throw notFound();
  if (!FIELDS.includes(field) || !lead.enrichment?.fields?.[field]) throw badRequest('Unknown suggestion.');
  return saveEnrichment(strapi, lead.id, markFields(lead.enrichment, [field], 'dismissed'));
}

// ---------- agent action ----------

async function canEdit(strapi, actor, leadId) {
  const { canAccess } = require('../rbac');
  if (canAccess(actor.ctx, 'crm', 'leads', 'write')) return true;
  const row = await loadLead(strapi, actor.orgId, leadId);
  return Boolean(row && actor.id && String(relId(row.assignedTo)) === String(actor.id));
}

function registerEnrichmentActions(r, strapi) {
  r.define({
    key: ACTION_KEY,
    label: 'apply enriched company details',
    permission: (actor, input) => canEdit(strapi, actor, input.leadId),
    describe: (input) => `Apply ${Object.keys(input.values || {}).join(', ')} to company #${input.leadId}`,
    async execute(input, { orgId, record }) {
      const row = await loadLead(strapi, orgId, input.leadId);
      if (!row) throw new Error('Record not found.');
      const patch = cleanValues(input.values);
      const keys = Object.keys(patch);
      if (!keys.length) throw new Error('Nothing valid to apply.');
      const previous = Object.fromEntries(keys.map((k) => [k, row[k] ?? null]));
      const enrichment = markFields(row.enrichment, keys, 'applied', record?.id);
      await strapi.entityService.update(LEAD_UID, row.id, { data: { ...patch, ...(enrichment ? { enrichment } : {}) } });
      return {
        result: { applied: keys },
        undoData: { leadId: row.id, previous, keys },
        subject: { type: 'lead_company', id: row.id },
        summary: `Applied enriched ${keys.map((k) => LABELS[k].toLowerCase()).join(', ')} to "${row.companyName || `#${row.id}`}"`,
      };
    },
    async undo({ leadId, previous, keys }, { orgId }) {
      const row = await loadLead(strapi, orgId, leadId);
      if (!row) throw new Error('Record not found.');
      const enrichment = markFields(row.enrichment, keys || [], 'pending', null);
      await strapi.entityService.update(LEAD_UID, row.id, { data: { ...previous, ...(enrichment ? { enrichment } : {}) } });
    },
  });
}

module.exports = {
  FIELDS,
  LABELS,
  buildSuggestions,
  cleanValues,
  loadLead,
  runEnrichment,
  applyEnrichment,
  dismissEnrichment,
  registerEnrichmentActions,
};
