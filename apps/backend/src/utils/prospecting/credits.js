'use strict';

/**
 * Find leads credits and spending limits.
 *
 * One credit = one contact found (a named person with a confirmed email). It is taken before the lookup and
 * returned when nothing is found. Counters live on one row per organization and month, plus one row for the
 * whole platform's spending. Every change is a single conditional UPDATE, so two calls at once can never go
 * past a limit, also across processes.
 *
 * Bought credits (packs.js) have their own row that never resets: `bought` is the total ever bought and the same
 * counters show what was used. The monthly credits are always used first.
 */

const { UID, LOOKUPS_PER_CREDIT, SEARCHES_PER_CREDIT, BOUGHT_LOOKUPS_PER_CREDIT, totalLimitMicro, ProspectingError } = require('./config');

const TOTAL_KEY = 'platform:total';
const q = (uid) => strapi.db.query(uid);
const period = () => require('../ai').currentPeriod();
const meterKey = (orgId) => `org:${orgId}:${period().period}`;
const boughtKey = (orgId) => `org:${orgId}:bought`;

async function ensureMeter(key, orgId = null) {
  const found = await q(UID.meter).findOne({ where: { key } });
  if (found) return found;
  try {
    return await q(UID.meter).create({ data: { key, used: 0, lookups: 0, searches: 0, costMicro: 0, bought: 0, organization: orgId } });
  } catch (e) {
    const again = await q(UID.meter).findOne({ where: { key } }); // another request created it first
    if (again) return again;
    throw e;
  }
}

/** Adds `delta` to the counters of one row when every `max` still holds. Returns false when a limit is reached. */
async function bump(key, delta, max = {}, knex = strapi.db.connection) {
  const meta = strapi.db.metadata.get(UID.meter);
  const col = (a) => meta.attributes[a].columnName || a;
  const query = knex(meta.tableName).where(col('key'), key);
  for (const [a, limit] of Object.entries(max)) query.andWhereRaw('?? + ? <= ?', [col(a), delta[a], limit]);
  const set = Object.fromEntries(Object.entries(delta).map(([a, n]) => [col(a), knex.raw('?? + ?', [col(a), n])]));
  return (await query.update(set)) > 0;
}

async function allowance(orgId) {
  const crm = (await require('../saas-access').getOrgAccess(strapi, orgId)).crm;
  return crm?.access === 'full' ? Number(crm.leadCreditsMonthly) || 0 : 0;
}

async function ensureBought(orgId) {
  await ensureMeter(boughtKey(orgId), orgId);
  return boughtKey(orgId);
}

/** What the platform may still spend, in micro USD. */
async function unspentMicro() {
  const total = await q(UID.meter).findOne({ where: { key: TOTAL_KEY } });
  return totalLimitMicro() - (total?.costMicro || 0);
}

/** Bought credits not used yet, across all organizations. */
async function outstandingBought() {
  const rows = await q(UID.meter).findMany({ where: { bought: { $gt: 0 } }, select: ['bought', 'used'] });
  return rows.reduce((sum, r) => sum + r.bought - r.used, 0);
}

/** The counters a request may use, in order: this month's credits, then the bought ones. */
async function buckets(orgId) {
  const [limit, extra] = await Promise.all([allowance(orgId), q(UID.meter).findOne({ where: { key: boughtKey(orgId) } })]);
  const list = [{ key: meterKey(orgId), limit, lookups: limit * LOOKUPS_PER_CREDIT }];
  // `bought` only grows, so a value read just before a purchase is only ever too low.
  if (limit && extra?.bought) list.push({ key: extra.key, limit: extra.bought, lookups: extra.bought * BOUGHT_LOOKUPS_PER_CREDIT });
  return list;
}

async function status(orgId) {
  const [limit, meter, extra] = await Promise.all([
    allowance(orgId),
    q(UID.meter).findOne({ where: { key: meterKey(orgId) } }),
    q(UID.meter).findOne({ where: { key: boughtKey(orgId) } }),
  ]);
  const bought = extra?.bought || 0;
  const used = meter?.used || 0;
  const searches = meter?.searches || 0;
  return {
    resetsOn: period().resetsOn,
    allowance: limit,
    used,
    remaining: Math.max(0, limit - used),
    bought: Math.max(0, bought - (extra?.used || 0)),
    lookups: meter?.lookups || 0,
    searchLimit: limit * SEARCHES_PER_CREDIT,
    searches,
    searchesRemaining: Math.max(0, limit * SEARCHES_PER_CREDIT - searches) + Math.max(0, bought * SEARCHES_PER_CREDIT - (extra?.searches || 0)),
  };
}

/**
 * Takes a search or a contact lookup and sets aside its highest possible cost.
 * Returns the ledger entry; finish it with settle().
 */
async function reserve(orgId, { kind, userId, prospectId = null, maxMicro }) {
  await ensureMeter(meterKey(orgId), orgId);
  const { resetsOn } = period();
  const delta = kind === 'search' ? { searches: 1 } : { used: 1, lookups: 1 };
  let key = null;
  for (const b of await buckets(orgId)) {
    const max = kind === 'search' ? { searches: b.limit * SEARCHES_PER_CREDIT } : { used: b.limit, lookups: b.lookups };
    if (await bump(b.key, delta, max)) {
      key = b.key;
      break;
    }
  }
  if (!key) {
    const s = await status(orgId);
    if (kind === 'search') throw new ProspectingError(`You have used all your searches for this month. They reset on ${resetsOn}.`, 'SEARCH_LIMIT', 429);
    if (s.remaining + s.bought > 0) throw new ProspectingError(`You have reached the limit of lookups that found nobody. It resets on ${resetsOn}. Contact us if you need more before then.`, 'LOOKUP_LIMIT', 429);
    throw new ProspectingError(`You have used all your lead credits. ${s.allowance} more arrive on ${resetsOn}.`, 'LEAD_CREDITS_EXHAUSTED', 402);
  }
  await ensureMeter(TOTAL_KEY);
  if (!(await bump(TOTAL_KEY, { costMicro: maxMicro }, { costMicro: totalLimitMicro() }))) {
    await bump(key, Object.fromEntries(Object.keys(delta).map((a) => [a, -1])));
    strapi.log.error('[prospecting] platform spending limit reached (PROSPECTING_TOTAL_LIMIT_USD)');
    throw new ProspectingError('Find leads is paused for now. Please try again later.', 'SPEND_LIMIT', 503);
  }
  return q(UID.entry).create({ data: { kind, status: 'pending', meterKey: key, credits: kind === 'search' ? 0 : 1, reservedMicro: maxMicro, costMicro: 0, prospectId, user: userId, organization: orgId } });
}

/**
 * Closes a reservation once. keepCredit=false gives the credit back; returnUse=true also gives the search or
 * lookup back (the service failed, nothing was delivered). The difference to the real cost is released.
 */
async function settle(entry, { costMicro, keepCredit = false, returnUse = false }) {
  const cost = Math.max(0, Math.ceil(Number(costMicro) || 0));
  const { count } = await q(UID.entry).updateMany({ where: { id: entry.id, status: 'pending' }, data: { status: keepCredit ? 'charged' : 'returned', costMicro: cost } });
  if (!count) return false;
  const delta = {};
  if (entry.kind === 'search') {
    if (returnUse) delta.searches = -1;
  } else {
    if (!keepCredit) delta.used = -1;
    if (returnUse) delta.lookups = -1;
  }
  if (Object.keys(delta).length) await bump(entry.meterKey, delta);
  await bump(entry.meterKey, { costMicro: cost });
  await bump(TOTAL_KEY, { costMicro: cost - entry.reservedMicro });
  return true;
}

/** Entries left open by a restart: give the credit back but keep the reserved cost, which may have been spent. */
async function sweepStale(before = new Date(Date.now() - 15 * 60000)) {
  const rows = await q(UID.entry).findMany({ where: { status: 'pending', createdAt: { $lt: before.toISOString() } }, limit: 500 });
  for (const e of rows) await settle(e, { costMicro: e.reservedMicro, returnUse: true });
  return rows.length;
}

module.exports = { TOTAL_KEY, bump, ensureBought, unspentMicro, outstandingBought, status, reserve, settle, sweepStale };
