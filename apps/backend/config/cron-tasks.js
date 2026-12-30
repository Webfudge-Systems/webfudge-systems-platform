'use strict';

/**
 * Daily SaaS billing reminders (no-op on Internal). Each reminder is recorded in
 * subscription.remindersSent so it is sent once.
 */

const { isSaas } = require('../src/utils/platform');
const { computeAccess } = require('../src/utils/saas-access');
const { sendMail, layout, escapeHtml } = require('../src/utils/mailer');

const SUB_UID = 'api::subscription.subscription';

function reminderFor(sub, access) {
  const end = access.endsAt ? new Date(access.endsAt).toISOString().slice(0, 10) : 'none';
  if (sub.status === 'trial') {
    if (access.access === 'full' && access.daysLeft <= 1) return { key: 'trial_1', subject: 'Your trial ends tomorrow', line: 'ends tomorrow' };
    if (access.access === 'full' && access.daysLeft <= 4) return { key: 'trial_4', subject: 'Your trial ends in 4 days', line: 'ends in 4 days' };
    if (access.access === 'read_only') return { key: 'trial_ended', subject: 'Your trial has ended', line: 'has ended. The app is now read-only for 7 days' };
    if (access.access === 'locked') return { key: 'trial_locked', subject: 'Your app is now locked', line: 'is now locked. Your data is kept for 90 days' };
    return null;
  }
  if (sub.planCode === 'free' || sub.status !== 'active') return null;
  if (access.access === 'full' && access.daysLeft <= 1) return { key: `renew_1_${end}`, subject: 'Your plan ends tomorrow', line: sub.cancelAtPeriodEnd ? 'ends tomorrow as you asked' : 'ends tomorrow. Renew to keep working without a break' };
  if (access.access === 'full' && access.daysLeft <= 7 && !sub.cancelAtPeriodEnd) return { key: `renew_7_${end}`, subject: 'Your plan renews in 7 days', line: 'ends in 7 days. Renew in advance to keep working without a break' };
  if (access.access === 'read_only') return { key: `expired_${end}`, subject: 'Your plan has ended', line: 'has ended. The app is read-only for 7 days' };
  if (access.access === 'locked') return { key: `locked_${end}`, subject: 'Your app is now locked', line: 'is now locked. Your data is kept for 90 days' };
  return null;
}

async function sendBillingReminders({ strapi }) {
  if (!isSaas()) return;
  const accountsUrl = (process.env.ACCOUNTS_URL || '').replace(/\/+$/, '');
  const subs = await strapi.entityService.findMany(SUB_UID, {
    filters: { status: { $in: ['trial', 'active'] } },
    populate: { app: true, organization: { populate: { owner: { fields: ['email', 'firstName'] } } } },
    limit: 5000,
  });

  for (const sub of subs) {
    const owner = sub.organization?.owner;
    if (!owner?.email || !sub.app) continue;
    const access = computeAccess(sub);
    const reminder = reminderFor(sub, access);
    const sent = sub.remindersSent || {};
    if (!reminder || sent[reminder.key]) continue;

    const what = `${sub.app.name} ${sub.status === 'trial' ? 'trial' : 'plan'} for ${sub.organization.name}`;
    await sendMail({
      to: owner.email,
      subject: `${reminder.subject} — ${sub.app.name}`,
      text: `Hi ${owner.firstName || 'there'}, your ${what} ${reminder.line}. Choose a plan: ${accountsUrl}/billing`,
      html: layout({
        heading: reminder.subject,
        bodyHtml: `<p>Hi ${escapeHtml(owner.firstName || 'there')},</p><p>Your ${escapeHtml(what)} ${escapeHtml(reminder.line)}.</p>`,
        cta: accountsUrl ? { href: `${accountsUrl}/billing?app=${sub.app.slug}`, label: 'Choose a plan' } : null,
      }),
    });
    await strapi.entityService.update(SUB_UID, sub.id, { data: { remindersSent: { ...sent, [reminder.key]: new Date().toISOString() } } });
  }
}

module.exports = {
  billingReminders: {
    task: sendBillingReminders,
    options: { rule: '30 9 * * *', tz: 'Asia/Kolkata' },
  },
  /** G5: flag first-contact SLA breaches every 5 minutes (notifies owners, optional reassignment). */
  leadSlaBreaches: {
    task: async ({ strapi }) => {
      try {
        const { processSlaBreaches } = require('../src/utils/lead-assignment');
        const n = await processSlaBreaches(strapi);
        if (n) strapi.log.info(`[cron] lead SLA: ${n} breach(es) flagged`);
      } catch (e) {
        strapi.log.error(`[cron] lead SLA failed: ${e?.message || e}`);
      }
    },
    options: { rule: '*/5 * * * *' },
  },
  /** G7: IndiaMART Pull API — only for orgs that turned pull on (SaaS only; no-op otherwise). */
  indiamartPull: {
    task: async ({ strapi }) => {
      if (!isSaas()) return;
      try {
        const { pullAllConfigured } = require('../src/utils/lead-capture/indiamart-pull');
        await pullAllConfigured(strapi);
      } catch (e) {
        strapi.log.error(`[cron] IndiaMART pull failed: ${e?.message || e}`);
      }
    },
    options: { rule: '*/10 * * * *' },
  },
  /** Find leads: delete companies nobody added within 90 days, and close lookups a restart left open. */
  prospectCleanup: {
    task: async ({ strapi }) => {
      if (!isSaas()) return;
      try {
        await require('../src/utils/prospecting').cleanup();
      } catch (e) {
        strapi.log.error(`[cron] prospect cleanup failed: ${e?.message || e}`);
      }
    },
    options: { rule: '35 3 * * *', tz: 'Asia/Kolkata' },
  },
  /** G7: keep the lead-capture event log to 60 days. */
  leadCaptureEventPrune: {
    task: async ({ strapi }) => {
      if (!isSaas()) return;
      try {
        const before = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString();
        await strapi.db.query('api::lead-capture-event.lead-capture-event').deleteMany({ where: { createdAt: { $lt: before } } });
      } catch (e) {
        strapi.log.error(`[cron] lead capture event prune failed: ${e?.message || e}`);
      }
    },
    options: { rule: '15 3 * * *', tz: 'Asia/Kolkata' },
  },
  /** W17: Friday 16:00 IST, Fudge Nexa drafts each active project's weekly update for approval (SaaS + AI + Business plan). */
  weeklyStatusDrafts: {
    task: async ({ strapi }) => {
      if (!isSaas() || String(process.env.WEEKLY_STATUS_CRON || '').toLowerCase() === 'off') return;
      try {
        const { runWeeklyDrafts } = require('../src/utils/status-reports');
        const c = await runWeeklyDrafts(strapi);
        if (c.created || c.failed) strapi.log.info(`[cron] weekly status drafts: ${c.created} created, ${c.skipped} skipped, ${c.failed} failed (${c.orgs} orgs)`);
      } catch (e) {
        strapi.log.error(`[cron] weekly status drafts failed: ${e?.message || e}`);
      }
    },
    options: { rule: process.env.WEEKLY_STATUS_CRON_RULE || '0 16 * * 5', tz: 'Asia/Kolkata' },
  },
  /** G19: 08:00 IST, each rep's "who to call and what to say" list (SaaS + crm.deal_health plan feature). */
  dealCallLists: {
    task: async ({ strapi }) => {
      if (!isSaas() || String(process.env.DEAL_CALL_LIST_CRON || '').toLowerCase() === 'off') return;
      try {
        const { runDailyCallLists } = require('../src/utils/deal-health-loader');
        const c = await runDailyCallLists(strapi);
        strapi.log.info(`[cron] deal call lists: ${c.reps} reps in ${c.orgs} orgs, ${c.ai} deals read by AI, ${c.failed} failed`);
      } catch (e) {
        strapi.log.error(`[cron] deal call lists failed: ${e?.message || e}`);
      }
    },
    options: { rule: process.env.DEAL_CALL_LIST_CRON_RULE || '0 8 * * *', tz: 'Asia/Kolkata' },
  },
  /** G11: 02:30 IST, rule-based scores for leads without one (and stale rule scores). No AI credits used. */
  leadScoreBackfill: {
    task: async ({ strapi }) => {
      if (String(process.env.LEAD_SCORE_AUTO || '').toLowerCase() === 'off') return;
      try {
        const { backfillScores } = require('../src/utils/lead-scoring');
        const r = await backfillScores(strapi, { limit: Number(process.env.LEAD_SCORE_BACKFILL_LIMIT) || 1000 });
        if (r.scored || r.failed) strapi.log.info(`[cron] lead score backfill: ${r.scored} scored, ${r.failed} failed`);
      } catch (e) {
        strapi.log.error(`[cron] lead score backfill failed: ${e?.message || e}`);
      }
    },
    options: { rule: process.env.LEAD_SCORE_BACKFILL_CRON_RULE || '30 2 * * *', tz: 'Asia/Kolkata' },
  },
  /** G14: run due cadence steps every 15 minutes (SaaS only); stops enrolments whose lead replied. */
  crmCadences: {
    task: async ({ strapi }) => {
      if (!isSaas()) return;
      try {
        const { processDueEnrollments } = require('../src/utils/cadences');
        const n = await processDueEnrollments(strapi);
        if (n) strapi.log.info(`[cron] cadences: ${n} enrolment(s) processed`);
      } catch (e) {
        strapi.log.error(`[cron] cadences failed: ${e?.message || e}`);
      }
    },
    options: { rule: process.env.CRM_CADENCE_CRON_RULE || '*/15 * * * *' },
  },
  /** G12: AI SDR every minute: start runs whose working hours opened, end runs the lead never answered (SaaS only). */
  growSdr: {
    task: async ({ strapi }) => {
      if (!isSaas()) return;
      try {
        const r = await require('../src/utils/grow-sdr').sweep();
        if (r.started || r.ended) strapi.log.info(`[cron] ai sdr: ${r.started} started, ${r.ended} ended`);
      } catch (e) {
        strapi.log.error(`[cron] ai sdr failed: ${e?.message || e}`);
      }
    },
    options: { rule: process.env.GROW_SDR_CRON_RULE || '* * * * *' },
  },
  /** P6: run due workflow jobs (retries, delays) every minute, and emit task.overdue every 15 minutes (SaaS only). */
  workflowJobs: {
    task: async ({ strapi }) => {
      if (!isSaas()) return;
      try {
        const W = require('../src/utils/workflows');
        const n = await W.processDue(strapi);
        if (n) strapi.log.info(`[cron] workflows: ${n} run(s) processed`);
        if (new Date().getMinutes() % 15 === 0) await W.emitOverdueTasks(strapi);
      } catch (e) {
        strapi.log.error(`[cron] workflows failed: ${e?.message || e}`);
      }
    },
    options: { rule: '* * * * *' },
  },
  /** G9: pull new mail for every connected Gmail/Outlook mailbox every 5 minutes (SaaS only). */
  emailSync: {
    task: async ({ strapi }) => {
      if (!isSaas() || String(process.env.EMAIL_SYNC_CRON || '').toLowerCase() === 'off') return;
      try {
        const r = await require('../src/utils/email-sync/service').syncAll(strapi);
        if (r.stored || r.failed) strapi.log.info(`[cron] email sync: ${r.stored} stored from ${r.accounts} mailbox(es), ${r.failed} failed`);
      } catch (e) {
        strapi.log.error(`[cron] email sync failed: ${e?.message || e}`);
      }
    },
    options: { rule: process.env.EMAIL_SYNC_CRON_RULE || '*/5 * * * *' },
  },
  /** G9: two-way calendar sync for every connected Google / Outlook calendar, every 10 minutes (SaaS only). */
  calendarSync: {
    task: async ({ strapi }) => {
      if (!isSaas() || String(process.env.CALENDAR_SYNC_CRON || '').toLowerCase() === 'off') return;
      try {
        const r = await require('../src/utils/calendar-sync/service').syncAll(strapi);
        if (r.pulled || r.pushed || r.failed) strapi.log.info(`[cron] calendar sync: ${r.pulled} pulled, ${r.pushed} pushed across ${r.accounts} calendar(s), ${r.failed} failed`);
      } catch (e) {
        strapi.log.error(`[cron] calendar sync failed: ${e?.message || e}`);
      }
    },
    options: { rule: process.env.CALENDAR_SYNC_CRON_RULE || '*/10 * * * *' },
  },
  /** C12: pull new mail for every connected Connect mailbox channel and retry queued e-mail / SMS sends, every 2 minutes (SaaS only). */
  connectEmailSmsJobs: {
    task: async ({ strapi }) => {
      if (!isSaas()) return;
      try {
        if (String(process.env.EMAIL_SYNC_CRON || '').toLowerCase() !== 'off') {
          const r = await require('../src/utils/connect-email').syncAll();
          if (r.stored || r.failed) strapi.log.info(`[cron] connect email: ${r.stored} stored from ${r.channels} mailbox(es), ${r.failed} failed`);
        }
        const n = (await require('../src/utils/connect-email').retryDue()) + (await require('../src/utils/connect-sms').retryDue());
        if (n) strapi.log.info(`[cron] connect email/sms: ${n} queued message(s) re-dispatched`);
      } catch (e) {
        strapi.log.error(`[cron] connect email/sms failed: ${e?.message || e}`);
      }
    },
    options: { rule: '*/2 * * * *' },
  },
  /** C13: resume chatbot sessions whose delay is over and expire stale ones, every minute (SaaS only). */
  connectFlowJobs: {
    task: async ({ strapi }) => {
      if (!isSaas()) return;
      try {
        const r = await require('../src/utils/connect-flows').processDue();
        if (r.resumed || r.expired) strapi.log.info(`[cron] connect flows: ${r.resumed} resumed, ${r.expired} expired`);
      } catch (e) {
        strapi.log.error(`[cron] connect flows failed: ${e?.message || e}`);
      }
    },
    options: { rule: '* * * * *' },
  },
  /** C20: daily 03:15 IST, delete Connect messages older than each org's retention days (SaaS only; default keep forever). */
  connectRetention: {
    task: async ({ strapi }) => {
      if (!isSaas()) return;
      try {
        const r = await require('../src/utils/connect-consent').runRetention();
        if (r.messages) strapi.log.info(`[cron] connect retention: ${r.messages} message(s), ${r.conversations} conversation(s) removed`);
      } catch (e) {
        strapi.log.error(`[cron] connect retention failed: ${e?.message || e}`);
      }
    },
    options: { rule: process.env.CONNECT_RETENTION_CRON_RULE || '15 3 * * *', tz: 'Asia/Kolkata' },
  },
  /** G25: 01:45 IST, scan every org on the plan for probable duplicate companies and store the report (SaaS only; nothing is merged). */
  crmDedupeScan: {
    task: async ({ strapi }) => {
      if (!isSaas() || String(process.env.CRM_DEDUPE_CRON || '').toLowerCase() === 'off') return;
      try {
        const r = await require('../src/utils/enrichment/dedupe').runNightly(strapi);
        strapi.log.info(`[cron] duplicate scan: ${r.groups} group(s) in ${r.orgs} orgs, ${r.failed} failed`);
      } catch (e) {
        strapi.log.error(`[cron] duplicate scan failed: ${e?.message || e}`);
      }
    },
    options: { rule: process.env.CRM_DEDUPE_CRON_RULE || '45 1 * * *', tz: 'Asia/Kolkata' },
  },
  /** G21: retry Meta Conversions API events that failed transiently, every 10 minutes (SaaS only). */
  metaCapiRetry: {
    task: async ({ strapi }) => {
      if (!isSaas()) return;
      try {
        const n = await require('../src/utils/meta-capi').retryDue(strapi);
        if (n) strapi.log.info(`[cron] meta capi: ${n} event(s) retried`);
      } catch (e) {
        strapi.log.error(`[cron] meta capi retry failed: ${e?.message || e}`);
      }
    },
    options: { rule: '*/10 * * * *' },
  },
  /** C5: retry WhatsApp (Gupshup) sends that failed transiently, every minute (SaaS only). */
  connectWhatsappRetry: {
    task: async ({ strapi }) => {
      if (!isSaas()) return;
      try {
        const n = await require('../src/utils/connect-whatsapp').retryDue();
        if (n) strapi.log.info(`[cron] whatsapp: ${n} queued message(s) re-dispatched`);
      } catch (e) {
        strapi.log.error(`[cron] whatsapp retry failed: ${e?.message || e}`);
      }
    },
    options: { rule: '* * * * *' },
  },
  /** C16: payment requests past their expiry become expired, every 10 minutes (SaaS only). */
  connectCommerceExpire: {
    task: async ({ strapi }) => {
      if (!isSaas()) return;
      try {
        const n = await require('../src/utils/connect-commerce').expireDue();
        if (n) strapi.log.info(`[cron] connect commerce: ${n} payment request(s) expired`);
      } catch (e) {
        strapi.log.error(`[cron] connect commerce expiry failed: ${e?.message || e}`);
      }
    },
    options: { rule: '*/10 * * * *' },
  },
  /** C8: start due scheduled broadcasts and send one throttled batch per sending broadcast, every minute (SaaS only). */
  connectBroadcastsTick: {
    task: async ({ strapi }) => {
      if (!isSaas()) return;
      try {
        const r = await require('../src/utils/connect-broadcasts').tick();
        if (r.started || r.sent) strapi.log.info(`[cron] broadcasts: ${r.started} started, ${r.sent} recipient(s) processed`);
      } catch (e) {
        strapi.log.error(`[cron] broadcasts failed: ${e?.message || e}`);
      }
    },
    options: { rule: '* * * * *' },
  },
};
