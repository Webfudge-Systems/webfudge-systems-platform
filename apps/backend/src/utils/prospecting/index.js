'use strict';

/**
 * Find leads: search companies, find one contact, add to the CRM. Found companies stay in their own list
 * (prospect) until a person adds them. Nothing here sends a message.
 */

const crypto = require('node:crypto');
const C = require('./config');
const Q = require('./quality');
const credits = require('./credits');
const { getProvider } = require('./provider');
const { STATES } = require('../enrichment/gstin');
const { SIZE_BANDS } = require('../enrichment/linkedin');
const { domainOf } = require('../enrichment/website');
const { normalizePhone } = require('../crm-dedupe');

const { UID, ProspectingError } = C;
const LEAD_UID = 'api::lead-company.lead-company';
const STALE_MS = 5 * 60000;
const q = (uid) => strapi.db.query(uid);
const text = (v, max) => String(v ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const intId = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
const STATE_NAMES = [...new Set(Object.values(STATES))].sort();

// ---------- removed people ----------
const hash = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const personHashes = ({ name, email, linkedIn, domain }) => [
  email && hash(`email:${email.toLowerCase()}`),
  linkedIn && hash(`li:${linkedIn.toLowerCase().replace(/\/+$/, '')}`),
  name && domain && hash(`person:${name.toLowerCase()}|${domain}`),
].filter(Boolean);

async function isSuppressed(person) {
  const hashes = personHashes(person);
  return hashes.length > 0 && (await q(UID.suppression).count({ where: { hash: { $in: hashes } } })) > 0;
}

// ---------- reading ----------
function view(p, leadId) {
  const { id, kind, name, website, domain, phone, city, state, address, industry, employees, description, linkedIn, status, personName, personTitle, personLinkedIn, email, provider, contactCheckedAt, leadCompanyId } = p;
  return {
    id, kind, name, website, phone, city, state, address, industry, employees, description, linkedIn, status, personName, personTitle, personLinkedIn, email, provider, contactCheckedAt,
    leadCompanyId: leadCompanyId || leadId || null,
    canFindContact: status === 'found' && Boolean(domain),
    canAdd: !['added', 'looking'].includes(status) && Boolean(email || phone),
  };
}

/** Existing CRM lead per prospect: same website, or same phone. Map of prospect id → lead id. */
async function matchLeads(orgId, prospects) {
  const domains = [...new Set(prospects.map((p) => p.domain).filter(Boolean))];
  const phones = [...new Set(prospects.map((p) => p.phone).filter(Boolean))];
  const { phoneVariants } = require('../lead-ingest');
  const or = [...domains.map((d) => ({ website: { $containsi: d } })), ...(phones.length ? [{ phone: { $in: phones.flatMap(phoneVariants) } }] : [])];
  if (!or.length) return new Map();
  const leads = await q(LEAD_UID).findMany({ where: { organization: orgId, $or: or }, select: ['id', 'website', 'phone'], orderBy: { id: 'asc' }, limit: 500 });
  const out = new Map();
  for (const p of prospects) {
    const hit = leads.find((l) => (p.domain && domainOf(l.website) === p.domain) || (p.phone && normalizePhone(l.phone) === p.phone));
    if (hit) out.set(p.id, hit.id);
  }
  return out;
}

async function present(orgId, rows) {
  const leads = await matchLeads(orgId, rows);
  return rows.map((r) => view(r, leads.get(r.id)));
}

async function listProspects(orgId, { page = 1 } = {}) {
  const n = Math.max(1, Math.min(1000, intId(page) || 1));
  const where = { organization: orgId, status: { $ne: 'dismissed' } };
  const [rows, total] = await Promise.all([
    q(UID.prospect).findMany({ where, orderBy: [{ lastFoundAt: 'desc' }, { id: 'asc' }], limit: C.PAGE_SIZE, offset: (n - 1) * C.PAGE_SIZE }),
    q(UID.prospect).count({ where }),
  ]);
  return { prospects: await present(orgId, rows), page: n, pageSize: C.PAGE_SIZE, total };
}

async function loadProspect(orgId, id) {
  const row = intId(id) && (await q(UID.prospect).findOne({ where: { id: intId(id), organization: orgId } }));
  if (!row) throw new ProspectingError('Company not found.', 'NOT_FOUND', 404);
  return row;
}

// ---------- search ----------
function cleanFilters(input = {}) {
  const mode = input.mode === 'places' ? 'places' : 'companies';
  const what = text(input.what, 80);
  const city = text(input.city, 60);
  const state = STATE_NAMES.find((s) => s.toLowerCase() === text(input.state, 60).toLowerCase()) || '';
  if (what.length < 2) throw new ProspectingError('Say what kind of company to look for.', 'BAD_FILTERS');
  if (!city && !state) throw new ProspectingError('Pick a state or enter a city.', 'BAD_FILTERS');
  const size = SIZE_BANDS.includes(input.size) ? input.size : '';
  const [min, max] = size ? size.split('-').map((n) => parseInt(n, 10)) : [];
  return { mode, what, city: city || undefined, state: state || undefined, size: size || undefined, employeesMin: min, employeesMax: max };
}

async function search(orgId, { userId, input = {} }) {
  const provider = getProvider();
  let filters;
  let cursor;
  if (input.searchId) {
    const prev = intId(input.searchId) && (await q(UID.search).findOne({ where: { id: intId(input.searchId), organization: orgId } }));
    if (!prev?.cursor) throw new ProspectingError('There are no more results for this search.', 'NO_MORE_RESULTS');
    filters = prev.filters;
    cursor = prev.cursor;
  } else filters = cleanFilters(input);

  const places = filters.mode === 'places';
  const entry = await credits.reserve(orgId, { kind: 'search', userId, maxMicro: places ? C.MAX_COST.places : C.MAX_COST.companies });
  let r;
  try {
    r = await provider[places ? 'searchPlaces' : 'searchCompanies']({ ...filters, cursor }, { orgId, key: `fl-search-${entry.id}` });
  } catch (e) {
    await credits.settle(entry, { costMicro: e.costMicro ?? entry.reservedMicro, returnUse: true });
    throw e;
  }
  await credits.settle(entry, { costMicro: r.costMicro, keepCredit: true });

  const now = new Date();
  const found = Q.cleanResults(r.rows, filters);
  const rows = [];
  for (const { key, ...company } of found) {
    const orgKey = hash(`${orgId}|${key}`);
    let row = await q(UID.prospect).findOne({ where: { orgKey } });
    if (!row) {
      try {
        row = await q(UID.prospect).create({ data: { ...company, orgKey, status: 'found', provider: r.treg.provider || C.providerMode(), lastFoundAt: now, organization: orgId } });
      } catch (e) {
        row = await q(UID.prospect).findOne({ where: { orgKey } }); // found by a colleague's search at the same moment
        if (!row) throw e;
      }
    } else await q(UID.prospect).update({ where: { id: row.id }, data: { lastFoundAt: now } });
    if (row.status !== 'dismissed') rows.push(row);
  }
  const saved = await q(UID.search).create({ data: { filters, cursor: r.cursor || null, resultCount: rows.length, user: userId, organization: orgId } });
  return { searchId: saved.id, hasMore: Boolean(r.cursor), prospects: await present(orgId, rows), credits: await credits.status(orgId) };
}

// ---------- contact ----------
async function findContact(orgId, { userId, id }) {
  const provider = getProvider();
  const p = await loadProspect(orgId, id);
  if (!p.domain) throw new ProspectingError('This company has no website of its own, so a contact cannot be found.', 'NO_WEBSITE');
  // One lookup at a time: only the request that flips the status goes on.
  const claim = await q(UID.prospect).updateMany({
    where: { id: p.id, $or: [{ status: 'found' }, { status: 'looking', lookingSince: { $lt: new Date(Date.now() - STALE_MS).toISOString() } }] },
    data: { status: 'looking', lookingSince: new Date() },
  });
  if (!claim.count) throw new ProspectingError('A contact was already looked up for this company.', 'ALREADY_LOOKED_UP', 409);
  const release = (data) => q(UID.prospect).update({ where: { id: p.id }, data: { lookingSince: null, ...data } });

  let entry;
  let spent = 0;
  try {
    entry = await credits.reserve(orgId, { kind: 'contact', userId, prospectId: p.id, maxMicro: C.MAX_COST.person + C.MAX_COST.email });
    const ctx = (step) => ({ orgId, key: `fl-${step}-${entry.id}` });
    const people = await provider.findPerson({ domain: p.domain }, ctx('person'));
    spent += people.costMicro;
    let person = Q.pickPerson(people.rows, p, people.treg);
    if (person && (await isSuppressed({ ...person, domain: p.domain }))) person = null;
    let email = null;
    if (person) {
      const r = await provider.findEmail({ domain: p.domain, person }, ctx('email'));
      spent += r.costMicro;
      email = Q.acceptEmail(r.output, p, r.treg);
      if (email && (await isSuppressed({ email }))) {
        email = null;
        person = null;
      }
    }
    await release({
      status: email ? 'contact_found' : person ? 'person_found' : 'no_contact',
      personName: person?.name || null, personTitle: person?.title || null, personLinkedIn: person?.linkedIn || null, email,
      contactCheckedAt: new Date(),
    });
    await credits.settle(entry, { costMicro: spent, keepCredit: Boolean(email) });
  } catch (e) {
    await release({ status: 'found' });
    if (entry) await credits.settle(entry, { costMicro: spent + (e.costMicro ?? 0), returnUse: true });
    throw e;
  }
  const [prospect] = await present(orgId, [await loadProspect(orgId, p.id)]);
  return { prospect, credits: await credits.status(orgId) };
}

// ---------- add to CRM ----------
async function addToCrm(orgId, { userId, ids }) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(intId).filter(Boolean))];
  if (!list.length || list.length > C.PAGE_SIZE) throw new ProspectingError(`Pick 1 to ${C.PAGE_SIZE} companies.`, 'BAD_SELECTION');
  const rows = await q(UID.prospect).findMany({ where: { id: { $in: list }, organization: orgId }, orderBy: { id: 'asc' } });
  const { contactAllowance, contactLimitMessage } = require('../saas-plans');
  const { ingestLead } = require('../lead-ingest');
  const room = await contactAllowance(strapi, orgId);
  const results = [];
  for (const p of rows) {
    const out = { id: p.id, name: p.name };
    results.push(out);
    if (p.status === 'added') Object.assign(out, { status: 'already_added', leadCompanyId: p.leadCompanyId });
    else if (!p.email && !p.phone) Object.assign(out, { status: 'skipped', message: 'No email or phone number yet.' });
    else if (room.remaining < 1) Object.assign(out, { status: 'skipped', message: contactLimitMessage(room.limit) });
    else {
      try {
        const existing = (await matchLeads(orgId, [p])).get(p.id);
        const r = await ingestLead(strapi, {
          orgId, source: C.SOURCE, sourceLabel: C.SOURCE_LABEL, externalId: `prospect:${p.id}`,
          existingLeadId: existing, actorId: userId, contactOnlyIfNamed: true,
          sourceDetails: { provider: p.provider, foundAt: p.createdAt, emailConfirmed: Boolean(p.email) },
          lead: { fullName: p.personName, jobTitle: p.personTitle, email: p.email, phone: p.phone, companyName: p.name, city: p.city, state: p.state, country: 'India', address: p.address, website: p.website, industry: p.industry },
        });
        await q(UID.prospect).update({ where: { id: p.id }, data: { status: 'added', leadCompanyId: r.leadCompanyId } });
        if (r.contactId) room.remaining -= 1;
        Object.assign(out, { status: r.status === 'created' ? 'created' : 'merged', leadCompanyId: r.leadCompanyId });
      } catch (e) {
        strapi.log.warn(`[prospecting] add ${p.id} failed: ${e?.message || e}`);
        Object.assign(out, { status: 'failed', message: 'Could not add this company. Try again.' });
      }
    }
  }
  return { results };
}

async function dismiss(orgId, id) {
  const p = await loadProspect(orgId, id);
  await q(UID.prospect).update({ where: { id: p.id }, data: { status: 'dismissed' } });
  return { id: p.id };
}

/**
 * Clears a found person. opt_out: they asked to be removed, so they are blocked and cleared for every
 * organization's list (only hashes are kept). wrong_person: cleared here only.
 */
async function removePerson(orgId, { userId, id, reason }) {
  const p = await loadProspect(orgId, id);
  if (!p.personName) throw new ProspectingError('There is no contact to remove.', 'NO_CONTACT');
  const clear = { personName: null, personTitle: null, personLinkedIn: null, email: null };
  const optOut = reason === 'opt_out';
  strapi.log.info(`[prospecting] person removed org=${orgId} user=${userId} prospect=${p.id} reason=${optOut ? 'opt_out' : 'wrong_person'}`);
  if (optOut) {
    for (const h of personHashes({ name: p.personName, email: p.email, linkedIn: p.personLinkedIn, domain: p.domain })) {
      if (!(await q(UID.suppression).count({ where: { hash: h } }))) await q(UID.suppression).create({ data: { hash: h } }).catch(() => {});
    }
    const or = [{ domain: p.domain, personName: { $eqi: p.personName } }, ...(p.email ? [{ email: p.email }] : [])];
    const same = await q(UID.prospect).findMany({ where: { $or: or }, select: ['id', 'status'], limit: 1000 });
    for (const s of same) await q(UID.prospect).update({ where: { id: s.id }, data: { ...clear, ...(s.status === 'added' || s.status === 'dismissed' ? {} : { status: 'no_contact' }) } });
  } else await q(UID.prospect).update({ where: { id: p.id }, data: { ...clear, removedReason: 'wrong_person', ...(p.status === 'added' ? {} : { status: 'no_contact' }) } });
  const [prospect] = await present(orgId, [await loadProspect(orgId, p.id)]);
  return { prospect };
}

/** Nightly: close entries a restart left open, and delete companies nobody added within the retention period. */
async function cleanup(now = new Date()) {
  const stale = await credits.sweepStale();
  const before = new Date(now.getTime() - C.RETENTION_DAYS * 864e5).toISOString();
  const { count } = await q(UID.prospect).deleteMany({ where: { status: { $ne: 'added' }, lastFoundAt: { $lt: before } } });
  await q(UID.search).deleteMany({ where: { createdAt: { $lt: before } } });
  // The CRM lead now holds the details of added companies; keep only the link here.
  const old = await q(UID.prospect).updateMany({ where: { status: 'added', lastFoundAt: { $lt: before }, personName: { $notNull: true } }, data: { personName: null, personTitle: null, personLinkedIn: null, email: null } });
  return { stale, deleted: count, cleared: old.count };
}

module.exports = { STATE_NAMES, SIZE_BANDS, cleanFilters, listProspects, search, findContact, addToCrm, dismiss, removePerson, cleanup, status: credits.status };
