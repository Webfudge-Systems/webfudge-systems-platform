'use strict';

/**
 * Connect plan limits (C18): agent seats and chatbot caps, enforced server side.
 * An agent is an active member whose organization role consumes a Connect seat. Read-only style
 * roles (viewer, guest, client) do not. Limits come from the Connect subscription (flat plan:
 * Pro 3 agents, Business 10); trials are not capped.
 */

const { isSaas } = require('./platform');
const { planEntitlements, PLAN_LIMITS } = require('./saas-plans');
const { MEMBERSHIP_UID } = require('./saas-org');

const NON_SEAT_ROLES = new Set(['viewer', 'guest', 'client']);

async function connectSubscription(strapi, orgId) {
  const [sub] = await strapi.entityService.findMany('api::subscription.subscription', {
    filters: { organization: orgId, app: { slug: 'connect' } },
    populate: { plan: true, app: true },
    limit: 1,
  });
  return sub || null;
}

async function seatCount(strapi, orgId) {
  const members = await strapi.entityService.findMany(MEMBERSHIP_UID, { filters: { organization: orgId, isActive: true }, populate: { role: true }, limit: -1 });
  return members.filter((m) => !NON_SEAT_ROLES.has(String(m.role?.code || m.role?.name || '').toLowerCase())).length;
}

async function pendingInvites(strapi, orgId, excludeId) {
  const rows = await strapi.entityService.findMany('api::invitation.invitation', {
    filters: { organization: orgId, status: 'pending', expiresAt: { $gt: new Date() } }, limit: -1,
  });
  return rows.filter((r) => r.id !== excludeId).length;
}

/** { limit|null, used, pending, remaining|null, planCode, status } for the owner's seat meter. */
async function seatUsage(strapi, orgId) {
  const sub = await connectSubscription(strapi, orgId);
  const paid = sub && sub.status === 'active' && sub.planCode && !['free', 'trial'].includes(sub.planCode);
  const limit = paid ? Number(sub.totalUsers) || planEntitlements(sub).limits.users || null : null;
  const used = await seatCount(strapi, orgId);
  const pending = await pendingInvites(strapi, orgId);
  return { limit, used, pending, remaining: limit == null ? null : Math.max(0, limit - used - pending), planCode: sub?.planCode || null, status: sub?.status || null, planName: sub?.plan?.name || null };
}

const seatMessage = (u) =>
  u.planCode === 'professional'
    ? `Your Fudge Connect Business plan includes ${u.limit} agents and all seats are taken. Contact us to add more.`
    : `Your Fudge Connect ${u.planName || 'Pro'} plan includes ${u.limit} agents and all seats are taken. Upgrade to Business for 10 agents.`;

/**
 * Null when `adding` more agents fit, else { message, code, limit, used }.
 * excludeInvitationId: the invitation being accepted (its seat is already counted as pending).
 */
async function seatProblem(strapi, orgId, adding = 1, { excludeInvitationId } = {}) {
  if (!isSaas()) return null;
  const sub = await connectSubscription(strapi, orgId);
  if (!sub) return null;
  const u = await seatUsage(strapi, orgId);
  if (u.limit == null) return null;
  const pending = await pendingInvites(strapi, orgId, excludeInvitationId);
  if (u.used + pending + adding <= u.limit) return null;
  return { code: 'PLAN_SEAT_LIMIT', limit: u.limit, used: u.used, message: seatMessage(u) };
}

/** Chatbots the plan allows (null = unlimited). Trial matches Business. */
async function chatbotLimit(strapi, orgId) {
  const sub = await connectSubscription(strapi, orgId);
  if (!sub) return 0;
  const tier = planEntitlements(sub).tier;
  const key = sub.planCode === 'trial' || sub.status === 'trial' ? 'trial' : sub.planCode;
  return PLAN_LIMITS.connect[key]?.maxChatbots ?? (tier === 'business' ? 10 : 1);
}

module.exports = { NON_SEAT_ROLES, connectSubscription, seatUsage, seatProblem, chatbotLimit };
