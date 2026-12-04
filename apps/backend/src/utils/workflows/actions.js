'use strict';

/**
 * Workflow actions. Each: { requires: [app, module, level], describe(ctx, cfg) → what it would do (dry run, no side effects),
 * run(ctx, cfg) → output }. Errors carry { code, retryable }. ctx = { strapi, orgId, payload, actor, render, deps, workflow, run, chain }.
 * Every write is scoped to ctx.orgId; ids coming from the canvas are re-checked against the org.
 */

const { getChannel } = require('./channels');
const { assertSafeUrl } = require('./ssrf');

const fail = (code, message, retryable = false) => Object.assign(new Error(message), { code, retryable });
const toId = (v) => {
  const n = parseInt(String(v?.id ?? v), 10);
  return Number.isNaN(n) || n <= 0 ? null : n;
};
const str = (v, max = 2000) => String(v ?? '').trim().slice(0, max);
const TABLE = { deal: 'api::deal.deal', lead: 'api::lead-company.lead-company', task: 'api::task.task' };

async function orgOwned(ctx, uid, id) {
  const row = id ? await ctx.strapi.entityService.findOne(uid, id, { populate: ['organization'] }) : null;
  return row && toId(row.organization) === ctx.orgId ? row : null;
}

async function orgMemberId(ctx, userId) {
  const id = toId(userId);
  if (!id) return null;
  const rows = await ctx.strapi.entityService.findMany('api::organization-user.organization-user', {
    filters: { organization: ctx.orgId, user: id, isActive: true }, limit: 1,
  });
  return rows.length ? id : null;
}

/** Record the action is about: deal / lead / task from the event payload. */
function subject(ctx, recordType) {
  const p = ctx.payload || {};
  const key = recordType || (p.deal ? 'deal' : p.lead ? 'lead' : p.task ? 'task' : null);
  const rec = key ? p[key] : null;
  return { key, id: toId(rec?.id), rec };
}

async function ownerEmail(ctx) {
  const p = ctx.payload || {};
  const uid = toId((p.deal || p.lead || p.task || {}).assignedTo);
  if (!uid || !(await orgMemberId(ctx, uid))) return null;
  const u = await ctx.strapi.entityService.findOne('plugin::users-permissions.user', uid, { fields: ['email'] });
  return u?.email || null;
}

async function recipients(ctx, cfg) {
  const raw = ctx.render(cfg.to).trim();
  const list = raw && raw !== 'owner' ? raw.split(/[,;\s]+/).filter(Boolean) : [await ownerEmail(ctx)].filter(Boolean);
  const bad = list.filter((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (!list.length) throw fail('NO_RECIPIENT', 'No email recipient: set "To" or assign an owner to the record.');
  if (bad.length) throw fail('BAD_RECIPIENT', `Not an email address: ${bad[0]}`);
  return list.slice(0, 10);
}

const ACTIONS = {
  action_send_email: {
    label: 'Send email', requires: ['crm', 'leads', 'read'],
    async describe(ctx, cfg) {
      return { to: await recipients(ctx, cfg), subject: ctx.render(cfg.subject), wouldSend: true };
    },
    async run(ctx, cfg) {
      const to = await recipients(ctx, cfg);
      const subjectLine = ctx.render(cfg.subject) || 'Workflow notification';
      const text = ctx.render(cfg.body);
      const { layout, escapeHtml } = require('../mailer');
      const html = layout({ heading: subjectLine, bodyHtml: `<p style="margin:0">${escapeHtml(text).replace(/\n/g, '<br>')}</p>` });
      let sent = 0;
      for (const address of to) if ((await ctx.deps.sendMail({ to: address, subject: subjectLine, text, html }))?.sent) sent += 1;
      return { to, delivered: sent, note: sent ? undefined : 'Email provider not configured: nothing was sent.' };
    },
  },

  action_create_task: {
    label: 'Create task', requires: ['pm', 'tasks', 'write'],
    async describe(ctx, cfg) {
      return { wouldCreateTask: ctx.render(cfg.title), dueInDays: Number(cfg.dueInDays) || 0, priority: cfg.priority || 'medium' };
    },
    async run(ctx, cfg) {
      const name = str(ctx.render(cfg.title), 200);
      if (!name) throw fail('INVALID_CONFIG', 'Task title is required.');
      const assignee = cfg.assignedTo ? await orgMemberId(ctx, cfg.assignedTo) : await orgMemberId(ctx, (subject(ctx).rec || {}).assignedTo);
      const days = Math.min(Math.max(Number(cfg.dueInDays) || 0, 0), 365);
      const lead = subject(ctx, 'lead'); const deal = subject(ctx, 'deal');
      const task = await ctx.strapi.entityService.create(TABLE.task, {
        data: {
          name, description: str(ctx.render(cfg.description), 4000) || undefined, status: 'SCHEDULED',
          priority: ['low', 'medium', 'high'].includes(cfg.priority) ? cfg.priority : 'medium',
          scheduledDate: new Date(Date.now() + days * 86400000).toISOString(), organization: ctx.orgId, tags: ['workflow'],
          ...(assignee ? { assignee } : {}),
          ...(lead.id && (await orgOwned(ctx, TABLE.lead, lead.id)) ? { leadCompany: lead.id } : {}),
          ...(deal.id && (await orgOwned(ctx, TABLE.deal, deal.id)) ? { deal: deal.id } : {}),
        },
      });
      return { taskId: task.id, name };
    },
  },

  action_update_deal: {
    label: 'Update deal field', requires: ['crm', 'deals', 'write'],
    async describe(ctx, cfg) {
      return { wouldSet: { [cfg.field]: ctx.render(cfg.value) }, dealId: subject(ctx, 'deal').id };
    },
    async run(ctx, cfg) {
      const { id } = subject(ctx, 'deal');
      const deal = await orgOwned(ctx, TABLE.deal, id);
      if (!deal) throw fail('NOT_FOUND', 'The deal for this event was not found in your organization.');
      const value = ctx.render(cfg.value);
      const data = {};
      if (cfg.field === 'stage') {
        if (!['discovery', 'prospect', 'proposal', 'negotiation', 'won', 'lost'].includes(value)) throw fail('INVALID_CONFIG', `Unknown deal stage "${value}".`);
        data.stage = value;
        if (value === 'won' || value === 'lost') data.closedAt = new Date().toISOString();
      } else if (cfg.field === 'value') {
        const n = Number(value);
        if (!Number.isFinite(n) || n < 0) throw fail('INVALID_CONFIG', 'Deal value must be a number.');
        data.value = n;
      } else if (cfg.field === 'priority') {
        if (!['low', 'medium', 'high'].includes(value)) throw fail('INVALID_CONFIG', 'Priority must be low, medium or high.');
        data.priority = value;
      } else throw fail('INVALID_CONFIG', `Field "${cfg.field}" cannot be changed by a workflow.`);
      await ctx.strapi.entityService.update(TABLE.deal, id, { data });
      if (data.stage && data.stage !== deal.stage) {
        await require('./index').emitEvent(ctx.strapi, 'deal.stage_changed', {
          orgId: ctx.orgId, payload: { deal: { ...deal, ...data, id }, previous: { stage: deal.stage } },
          eventId: `deal.stage_changed:${id}:${deal.stage}>${data.stage}:${ctx.run.id}`, chain: ctx.chain,
        });
      }
      return { dealId: id, set: data };
    },
  },

  action_assign_user: {
    label: 'Assign owner', requires: ['crm', 'leads', 'write'],
    async describe(ctx, cfg) {
      return { wouldAssign: cfg.assignedTo === 'rules' ? 'by assignment rules' : cfg.assignedTo, recordType: cfg.recordType || 'deal', recordId: subject(ctx, cfg.recordType || 'deal').id };
    },
    async run(ctx, cfg) {
      const type = cfg.recordType || 'deal';
      if (!TABLE[type]) throw fail('INVALID_CONFIG', 'Record type must be deal, lead or task.');
      const { id } = subject(ctx, type);
      const rec = await orgOwned(ctx, TABLE[type], id);
      if (!rec) throw fail('NOT_FOUND', `The ${type} for this event was not found in your organization.`);
      let userId;
      if (cfg.assignedTo === 'rules') {
        const picked = await require('../lead-assignment').pickAssignee(ctx.strapi, ctx.orgId, rec);
        userId = toId(picked?.userId ?? picked);
      } else userId = await orgMemberId(ctx, cfg.assignedTo);
      if (!userId || !(await orgMemberId(ctx, userId))) throw fail('INVALID_CONFIG', 'Choose a user from your organization (or "assignment rules").');
      await ctx.strapi.entityService.update(TABLE[type], id, { data: type === 'task' ? { assignee: userId } : { assignedTo: userId } });
      return { recordType: type, recordId: id, assignedTo: userId };
    },
  },

  action_add_note: {
    label: 'Add note', requires: ['crm', 'leads', 'write'],
    async describe(ctx, cfg) { return { wouldAddNote: ctx.render(cfg.content), on: cfg.recordType || 'deal' }; },
    async run(ctx, cfg) {
      const type = cfg.recordType || 'deal';
      const { id } = subject(ctx, type);
      if (!TABLE[type] || !(await orgOwned(ctx, TABLE[type], id))) throw fail('NOT_FOUND', `The ${type} for this event was not found in your organization.`);
      const content = str(ctx.render(cfg.content), 4000);
      if (!content) throw fail('INVALID_CONFIG', 'Note text is required.');
      const row = await ctx.strapi.entityService.create('api::crm-activity.crm-activity', {
        data: { organization: ctx.orgId, action: 'comment', subjectType: type, subjectId: id, summary: content, meta: { workflowId: ctx.workflow.id, runId: ctx.run.id } },
      });
      return { activityId: row.id };
    },
  },

  action_create_project: {
    label: 'Create project in Work', requires: ['pm', 'projects', 'write'],
    async describe(ctx, cfg) {
      const { rec } = subject(ctx, 'deal');
      return { wouldCreateProject: str(ctx.render(cfg.name), 200) || rec?.name || 'Delivery project', fromDealId: rec?.id ?? null, template: cfg.templateKey || null };
    },
    async run(ctx, cfg) {
      const { id: dealId } = subject(ctx, 'deal');
      const deal = dealId ? await orgOwned(ctx, TABLE.deal, dealId) : null;
      if (dealId && !deal) throw fail('NOT_FOUND', 'The deal for this event was not found in your organization.');
      if (deal) { // idempotent: one delivery project per deal
        const existing = await ctx.strapi.entityService.findMany('api::project.project', { filters: { organization: ctx.orgId, sourceDeal: dealId }, limit: 1 });
        if (existing.length) return { projectId: existing[0].id, existing: true };
      }
      const name = str(ctx.render(cfg.name), 200) || str(deal?.name, 200) || 'Delivery project';
      const full = deal ? await ctx.strapi.entityService.findOne(TABLE.deal, dealId, { populate: ['assignedTo', 'clientAccount'] }) : null;
      const pm = toId(full?.assignedTo);
      const data = {
        name, organization: ctx.orgId, status: 'PLANNING', description: deal ? str(deal.description, 4000) || undefined : undefined,
        ...(deal ? { sourceDeal: dealId } : {}),
        ...(pm && (await orgMemberId(ctx, pm)) ? { projectManager: pm } : {}),
        ...(full?.clientAccount ? { clientAccount: toId(full.clientAccount) } : {}),
        ...(Number(deal?.value) > 0 ? { budget: Number(deal.value) } : {}),
      };
      const templates = require('../project-templates');
      const template = cfg.templateKey ? templates.getTemplate(cfg.templateKey) : null;
      if (cfg.templateKey && !template) throw fail('INVALID_CONFIG', 'Unknown project template.');
      if (template) {
        const created = await templates.createProjectFromTemplate(ctx.strapi, { orgId: ctx.orgId, actorId: ctx.actor.userId, template, project: data, startDate: new Date().toISOString().slice(0, 10) });
        return { projectId: created.entry?.id, tasksCreated: created.taskCount };
      }
      const project = await ctx.strapi.entityService.create('api::project.project', { data });
      return { projectId: project.id };
    },
  },

  action_enroll_cadence: {
    label: 'Enrol lead in cadence', requires: ['crm', 'leads', 'write'],
    async describe(ctx, cfg) { return { wouldEnrol: subject(ctx, 'lead').id, cadenceId: cfg.cadenceId }; },
    async run(ctx, cfg) {
      const cadences = require('../cadences');
      const cadence = await ctx.strapi.entityService.findOne('api::crm-cadence.crm-cadence', toId(cfg.cadenceId), { populate: ['organization'] });
      if (!cadence || toId(cadence.organization) !== ctx.orgId) throw fail('NOT_FOUND', 'Cadence not found in your organization.');
      const leadId = subject(ctx, 'lead').id;
      if (!leadId) throw fail('NOT_FOUND', 'This event has no lead to enrol.');
      return cadences.enrollLeads(ctx.strapi, { orgId: ctx.orgId, cadence, leadIds: [leadId], actorUserId: ctx.actor.userId });
    },
  },

  action_send_whatsapp: {
    label: 'Send WhatsApp', requires: ['crm', 'leads', 'write'],
    async describe(ctx, cfg) {
      const ch = getChannel('whatsapp');
      return { channel: 'whatsapp', to: ctx.render(cfg.to), available: ch.available, note: ch.available ? undefined : ch.reason, wouldSend: ch.available };
    },
    async run(ctx, cfg) {
      return getChannel('whatsapp').send({ to: ctx.render(cfg.to), body: ctx.render(cfg.body) });
    },
  },

  utility_delay: {
    label: 'Wait', requires: null,
    async describe(ctx, cfg) { return { wouldWait: `${cfg.duration || 1} ${cfg.unit || 'days'}` }; },
    async run() { throw new Error('delay is handled by the engine'); },
  },

  utility_webhook: {
    label: 'Call webhook', requires: ['crm', 'settings', 'write'],
    async describe(ctx, cfg) {
      try { await assertSafeUrl(ctx.render(cfg.url), { lookup: ctx.deps.lookup }); return { wouldCall: `${cfg.method || 'POST'} ${ctx.render(cfg.url)}` }; }
      catch (e) { throw fail(e.code || 'URL_BLOCKED', e.message); }
    },
    async run(ctx, cfg) {
      const method = ['POST', 'PUT', 'PATCH', 'GET'].includes(String(cfg.method).toUpperCase()) ? String(cfg.method).toUpperCase() : 'POST';
      const url = ctx.render(cfg.url);
      await assertSafeUrl(url, { lookup: ctx.deps.lookup });
      let headers = { 'Content-Type': 'application/json', 'User-Agent': 'Webfudge-Workflows/1' };
      if (cfg.headers) {
        try { Object.assign(headers, typeof cfg.headers === 'string' ? JSON.parse(cfg.headers) : cfg.headers); } catch { throw fail('INVALID_CONFIG', 'Headers must be a JSON object.'); }
      }
      const body = method === 'GET' ? undefined : ctx.render(cfg.body) || JSON.stringify({ event: ctx.run.event, workflowId: ctx.workflow.id, data: ctx.payload });
      const res = await ctx.deps.fetch(url, { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(8000) });
      if (res.status >= 300 && res.status < 400) throw fail('REDIRECT_BLOCKED', 'The webhook redirected; redirects are not followed.');
      if (res.status >= 500 || res.status === 429) throw fail('WEBHOOK_FAILED', `Webhook responded ${res.status}`, true);
      if (res.status >= 400) throw fail('WEBHOOK_REJECTED', `Webhook responded ${res.status}`);
      return { status: res.status };
    },
  },
};

module.exports = { ACTIONS, fail };
