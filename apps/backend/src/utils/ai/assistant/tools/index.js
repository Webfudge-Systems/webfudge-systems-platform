'use strict';

/**
 * Assistant tool registry (reads, plus write tools that only create confirm-card proposals). A tool is:
 *   { key, app, allowed(ctx), description, input (JSON schema), run(tc, input) }
 * `app` is the subscription slug (null = always); `allowed` is the user's role/module permission.
 * The model only ever sees tools that pass BOTH checks, and both are checked again right before a
 * call (the tool name coming back from the model is not trusted).
 *
 * Adding a tool = one entry in one of the files below. Keep tools read-only, org-scoped, field
 * allowlisted and capped (see common.js).
 */

const { isSaas } = require('../../../platform');
const { getOrgAccess } = require('../../../saas-access');

const ALL_TOOLS = [...require('./org'), ...require('./grow'), ...require('./work'), ...require('./invoice'), ...require('./people'), ...require('./more')];

const byKey = new Map(ALL_TOOLS.map((t) => [t.key, t]));

/** App slug → true when the org's subscription lets the user read (full or read-only, not locked). */
async function readableApps(strapi, orgId) {
  if (!isSaas()) return null; // no subscriptions outside SaaS: gate on permissions only
  const access = await getOrgAccess(strapi, orgId);
  const out = {};
  for (const [slug, a] of Object.entries(access)) out[slug] = a.access === 'full' || a.access === 'read_only';
  return out;
}

function toolVisible(tool, ctx, apps) {
  if (tool.app && apps && !apps[tool.app]) return false;
  try {
    return Boolean(tool.allowed(ctx));
  } catch (_) {
    return false;
  }
}

/** Write tools (step 2). They only ever create a pending proposal; a person confirms on a card. */
const writeCache = new WeakMap();
function writeToolList(strapi) {
  if (!writeCache.has(strapi)) {
    const { writeTools } = require('./write');
    writeCache.set(strapi, writeTools(strapi, () => require('../../actions').getActionRunner(strapi)));
  }
  return writeCache.get(strapi);
}

const actorOf = (ctx) => ({ id: ctx.state.user?.id ?? null, orgId: ctx.state.orgId, ctx: { state: ctx.state } });

async function writeVisible(strapi, ctx, tool) {
  if (!tool.write) return true;
  try {
    return Boolean(await require('./write').definitions(strapi).find((d) => d.key === tool.key).canWrite(actorOf(ctx), undefined, ctx.state.orgId));
  } catch (_) {
    return false;
  }
}

/** Tools this user may use right now: reads, plus the writes their role and plan allow. */
async function toolsForUser(strapi, ctx) {
  const apps = await readableApps(strapi, ctx.state.orgId);
  const reads = ALL_TOOLS.filter((t) => toolVisible(t, ctx, apps));
  if (process.env.AI_ASSISTANT_WRITES === 'false') return reads;
  const writes = [];
  for (const t of writeToolList(strapi)) if (await writeVisible(strapi, ctx, t)) writes.push(t);
  return [...reads, ...writes];
}

/** Re-check one tool right before it runs. Returns an exposed error to throw, or null. */
async function recheck(strapi, ctx, tool) {
  if (tool.write) {
    if (process.env.AI_ASSISTANT_WRITES !== 'false' && (await writeVisible(strapi, ctx, tool))) return null;
    const e = new Error('You do not have permission to do that.');
    e.expose = true;
    return e;
  }
  const apps = await readableApps(strapi, ctx.state.orgId);
  if (toolVisible(tool, ctx, apps)) return null;
  const e = new Error('You do not have access to that information.');
  e.expose = true;
  return e;
}

module.exports = { ALL_TOOLS, byKey, toolsForUser, recheck };
