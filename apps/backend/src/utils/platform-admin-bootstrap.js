'use strict';

/**
 * SaaS only. Makes sure every email in PLATFORM_ADMIN_EMAILS has a working, permanent account:
 *
 *   1. a confirmed user (created with a random password if missing, so "Forgot password" works
 *      straight away; an existing account's password is never touched),
 *   2. admin membership in the "Webfudge Systems" organization (created if missing),
 *   3. an active, never-expiring subscription to every available app for that organization.
 *
 * Idempotent: runs on every boot and only fills gaps. Opt out with PLATFORM_ADMIN_BOOTSTRAP=false.
 *
 *   PLATFORM_ADMIN_EMAILS         comma-separated staff emails (also gates the vendor portal)
 *   PLATFORM_ADMIN_ORG_NAME       optional, default "Webfudge Systems"
 *   PLATFORM_ADMIN_DEV_PASSWORD   local dev only: password for newly created accounts. Ignored when
 *                                 NODE_ENV=production, so production still uses a random password + reset.
 */

const crypto = require('crypto');
const { isSaas } = require('./platform');
const { normalizeEmail, isEmail } = require('./auth-session');
const { uniqueUsernameFromEmail } = require('./user-username');
const { createOrganizationOwnerMembership } = require('./organization-role');
const { invalidateOrgAccess } = require('./saas-access');

const USER_UID = 'plugin::users-permissions.user';
const ORG_UID = 'api::organization.organization';
const MEMBER_UID = 'api::organization-user.organization-user';
const APP_UID = 'api::app.app';
const SUB_UID = 'api::subscription.subscription';

function adminEmails() {
  return [
    ...new Set(
      (process.env.PLATFORM_ADMIN_EMAILS || '')
        .split(',')
        .map(normalizeEmail)
        .filter(isEmail)
    ),
  ];
}

function devPassword() {
  const pw = process.env.PLATFORM_ADMIN_DEV_PASSWORD || '';
  return process.env.NODE_ENV !== 'production' && pw.length >= 8 ? pw : null;
}

function randomPassword() {
  // Meets passwordProblem(): 8+ chars with letters and digits. Nobody ever sees it; they reset it.
  return `${crypto.randomBytes(24).toString('hex')}aA1`;
}

function nameFromEmail(email) {
  const local = email.split('@')[0].replace(/[^a-z0-9]+/gi, ' ').trim();
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : 'Admin';
}

async function ensureUser(strapi, email) {
  const users = strapi.plugins['users-permissions'].services.user;
  const existing = await strapi.query(USER_UID).findOne({ where: { email } });
  if (existing) {
    if (!existing.confirmed || existing.blocked) {
      return users.edit(existing.id, { confirmed: true, blocked: false });
    }
    return existing;
  }
  const user = await users.add({
    username: await uniqueUsernameFromEmail(strapi, email),
    email,
    password: devPassword() || randomPassword(),
    firstName: nameFromEmail(email),
    lastName: '',
    confirmed: true,
    blocked: false,
    provider: 'local',
  });
  strapi.log.info(
    devPassword()
      ? `[platform-admin] created account for ${email} (password from PLATFORM_ADMIN_DEV_PASSWORD)`
      : `[platform-admin] created account for ${email} (use "Forgot password" to set a password)`
  );
  return user;
}

async function ensureOrganization(strapi, owner, emails) {
  const name = (process.env.PLATFORM_ADMIN_ORG_NAME || 'Webfudge Systems').trim();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'webfudge-systems';
  const [found] = await strapi.entityService.findMany(ORG_UID, { filters: { slug }, limit: 1 });
  const data = { status: 'active', onboardingCompleted: true, trialEndsAt: null };
  if (found) return strapi.entityService.update(ORG_UID, found.id, { data });
  return strapi.entityService.create(ORG_UID, {
    data: { ...data, name, slug, owner: owner.id, companyEmail: emails[0] },
  });
}

async function ensureMembership(strapi, org, user) {
  const [existing] = await strapi.entityService.findMany(MEMBER_UID, {
    filters: { user: user.id, organization: org.id },
    limit: 1,
  });
  if (!existing) return createOrganizationOwnerMembership(strapi, { userId: user.id, organizationId: org.id });
  if (!existing.isActive) return strapi.entityService.update(MEMBER_UID, existing.id, { data: { isActive: true } });
  return existing;
}

async function ensureSubscriptions(strapi, org) {
  const apps = await strapi.entityService.findMany(APP_UID, { filters: { isActive: true }, limit: 100 });
  let changed = 0;
  for (const app of apps) {
    if (app.slug === 'accounts' || app.availability === 'coming_soon') continue;
    // status active + no currentPeriodEnd = full access with no end date (see saas-access computeAccess).
    const data = {
      status: 'active',
      planCode: 'professional',
      billingCycle: 'annual',
      totalUsers: 1000,
      trialEndsAt: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      autoRenew: false,
    };
    const [sub] = await strapi.entityService.findMany(SUB_UID, {
      filters: { organization: org.id, app: app.id },
      limit: 1,
    });
    if (!sub) {
      await strapi.entityService.create(SUB_UID, {
        data: { ...data, organization: org.id, app: app.id, startDate: new Date(), remindersSent: {} },
      });
      changed += 1;
    } else if (sub.status !== 'active' || sub.planCode !== 'professional' || sub.currentPeriodEnd || sub.trialEndsAt) {
      await strapi.entityService.update(SUB_UID, sub.id, { data });
      changed += 1;
    }
  }
  invalidateOrgAccess(org.id);
  return changed;
}

async function bootstrapPlatformAdmins(strapi) {
  if (!isSaas() || process.env.PLATFORM_ADMIN_BOOTSTRAP === 'false') return null;
  const emails = adminEmails();
  if (!emails.length) return null;

  const users = [];
  for (const email of emails) users.push(await ensureUser(strapi, email));
  const org = await ensureOrganization(strapi, users[0], emails);
  for (const user of users) await ensureMembership(strapi, org, user);
  const subscriptions = await ensureSubscriptions(strapi, org);
  return { emails: emails.length, organization: org.slug, subscriptionsChanged: subscriptions };
}

module.exports = { bootstrapPlatformAdmins };
