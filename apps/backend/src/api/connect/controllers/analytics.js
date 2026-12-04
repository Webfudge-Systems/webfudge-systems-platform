'use strict';

/**
 * Connect analytics (C19, SaaS only): GET /connect-analytics/{summary,timeseries,agents}.
 * Manager / Admin / Owner only (connectCan 'analytics'), org taken from the verified session, never from the client.
 * Responses are cached in memory for a short TTL per org + endpoint + filters (the /api/connect prefix is skipped by the Redis cache).
 */
const { isSaas } = require('../../../utils/platform');
const { connectCan } = require('../../../utils/connect-roles');
const X = require('../../../utils/connect-inbox-ext');
const A = require('../../../utils/connect-analytics');

const TTL_MS = process.env.CONNECT_ANALYTICS_TTL_MS !== undefined ? Number(process.env.CONNECT_ANALYTICS_TTL_MS) : 60000;
const MAX_CACHE = 500;
const cache = new Map();
const intId = (v) => {
  const n = parseInt(String(v), 10);
  return Number.isNaN(n) || n <= 0 ? null : n;
};

async function handle(ctx, build) {
  if (!isSaas()) return ctx.notFound('Not available');
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
  const orgId = ctx.state.orgId;
  if (!orgId) return ctx.forbidden('No active organization');
  const role = await X.resolveRole(ctx);
  if (!connectCan(role, 'analytics')) return ctx.forbidden('Analytics requires manager access');
  const { from, to, tz, channelId, agentId } = ctx.query || {};
  let range;
  try { range = A.resolveRange({ from, to, tz: tz || 'UTC' }); } catch (e) { return ctx.badRequest(e.message); }
  if (channelId && !intId(channelId)) return ctx.badRequest('Invalid channelId');
  if (agentId && !intId(agentId)) return ctx.badRequest('Invalid agentId');
  const filters = { channelId: intId(channelId), assigneeId: intId(agentId) };
  const key = JSON.stringify([orgId, ctx.path, range.from, range.to, range.tz, filters]);
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) { ctx.body = hit.body; return; }
  const { rows, truncated } = await A.loadRows({ orgId, range, ...filters });
  const body = { data: build(rows, range), meta: { from: range.from, to: range.to, tz: range.tz, truncated, rowCap: A.ROW_CAP, generatedAt: new Date().toISOString() } };
  if (TTL_MS > 0) {
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
    cache.set(key, { exp: Date.now() + TTL_MS, body });
  }
  ctx.body = body;
}

module.exports = {
  summary: (ctx) => handle(ctx, (rows) => A.summarize(rows)),
  timeseries: (ctx) => handle(ctx, (rows, range) => A.timeseries(rows, range)),
  agents: (ctx) => handle(ctx, (rows) => A.leaderboard(rows)),
};
