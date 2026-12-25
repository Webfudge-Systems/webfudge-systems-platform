'use strict';

/**
 * Assistant tool registry (read only). A tool is:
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

const ALL_TOOLS = [...require('./org'), ...require('./grow'), ...require('./work'), ...require('./invoice')];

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

/** Tools this user may use right now. */
async function toolsForUser(strapi, ctx) {
  const apps = await readableApps(strapi, ctx.state.orgId);
  return ALL_TOOLS.filter((t) => toolVisible(t, ctx, apps));
}

/** Re-check one tool right before it runs. Returns an exposed error to throw, or null. */
async function recheck(strapi, ctx, tool) {
  const apps = await readableApps(strapi, ctx.state.orgId);
  if (toolVisible(tool, ctx, apps)) return null;
  const e = new Error('You do not have access to that information.');
  e.expose = true;
  return e;
}

module.exports = { ALL_TOOLS, byKey, toolsForUser, recheck };
