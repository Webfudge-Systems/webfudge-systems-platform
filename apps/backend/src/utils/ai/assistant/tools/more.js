'use strict';

/**
 * The rest of what Nexa can look up: people in the workspace, contacts, deals, clients, meetings, automations, team tasks,
 * capacity, timesheets, goals, retainers and customer chats. Read only. Where a screen already works a number out
 * (capacity, timesheets, goals, retainers, chats) the tool asks that screen's controller, so both always agree.
 */

const { canAccess, buildProjectListFiltersForUser, isPmOrgMemberRole } = require('../../../rbac');
const { runController } = require('../run-controller');
const { parseRange, userLabel, clampLimit, RANGE_PROPS } = require('./common');

const LEAD = 'api::lead-company.lead-company';
const CONTACT = 'api::contact.contact';
const DEAL = 'api::deal.deal';
const CLIENT = 'api::client-account.client-account';
const MEETING = 'api::meeting.meeting';
const TASK = 'api::task.task';
const PROJECT = 'api::project.project';
const ACTIVITY = 'api::crm-activity.crm-activity';
const OWNER = { assignedTo: { fields: ['username', 'firstName', 'lastName'] } };

const can = (app, mod) => (ctx) => canAccess(ctx, app, mod, 'read');
const input = (properties, required) => ({ type: 'object', properties, ...(required && { required }), additionalProperties: false });
const query = (description) => ({ type: 'string', maxLength: 100, description });
const limit = { type: 'integer', minimum: 1, maximum: 25 };
const id = { type: 'integer', minimum: 1 };
const fullName = (c) => [c?.firstName, c?.lastName].filter(Boolean).join(' ') || null;
const day = (v) => (v ? String(v).slice(0, 10) : null);
const clip = (s, n = 300) => (s && String(s).length > n ? `${String(s).slice(0, n)}...` : s || null);

/** One page of rows plus the total. */
async function list(tc, uid, { filters, fields, populate, sort, limit: n }) {
  const [rows, total] = await Promise.all([
    tc.strapi.entityService.findMany(uid, { filters, fields, populate, sort, limit: clampLimit(n) }),
    tc.strapi.entityService.count(uid, { filters }),
  ]);
  return { rows, meta: { total, count: rows.length, truncated: total > rows.length } };
}
const ask = (tc, uid, action, q = {}, params = {}) => runController(tc.strapi, uid, action, { state: tc.ctx.state, query: q, params }).catch((e) => { e.expose = true; throw e; });
/** Each word must match one of the fields, so "Priya Nair" finds first and last name. */
const words = (text, fields) => ({ $and: String(text).trim().split(/\s+/).slice(0, 5).map((w) => ({ $or: fields.map((f) => ({ [f]: { $containsi: w } })) })) });

/** Private deals stay private to their owner and to managers. */
const visibleDeals = (tc) => (canAccess(tc.ctx, 'crm', 'deals', 'manage') ? {} : { $or: [{ visibility: { $ne: 'private' } }, { visibility: { $null: true } }, { assignedTo: { id: tc.user.id } }] });

const DETAILS = {
  lead: { uid: LEAD, module: 'leads', subject: 'lead_company', fields: ['companyName', 'status', 'source', 'segment', 'industry', 'city', 'email', 'phone', 'website', 'dealValue', 'notes', 'nextConnectDate', 'aiScore', 'createdAt'] },
  contact: { uid: CONTACT, module: 'contacts', subject: 'contact', fields: ['firstName', 'lastName', 'jobTitle', 'companyName', 'email', 'phone', 'city', 'notes', 'createdAt'] },
  deal: { uid: DEAL, module: 'deals', subject: 'deal', fields: ['name', 'value', 'stage', 'priority', 'probability', 'expectedCloseDate', 'visibility', 'notes', 'lostReason', 'createdAt'] },
  client: { uid: CLIENT, module: 'client_accounts', subject: 'client_account', fields: ['companyName', 'industry', 'status', 'healthScore', 'email', 'phone', 'city', 'contractStartDate', 'contractEndDate', 'notes', 'createdAt'] },
};

module.exports = [
  {
    key: 'org.find_teammates', app: null, allowed: () => true,
    description: 'People in this organization with their user id. Call it before giving a record or task to someone by name.',
    input: input({ query: query('Part of the name. Empty lists everyone.') }),
    async run(tc, { query: q }) {
      const members = await tc.strapi.entityService.findMany('api::organization-user.organization-user', { filters: { organization: tc.orgId, isActive: true }, populate: { user: { fields: ['username', 'firstName', 'lastName'] }, role: { fields: ['name'] } }, limit: 500 });
      const all = members.filter((m) => m.user).map((m) => ({ userId: m.user.id, name: userLabel(m.user), role: m.role?.name || null, you: m.user.id === tc.user.id }));
      const hit = q ? all.filter((m) => String(m.name).toLowerCase().includes(q.toLowerCase().trim())) : all;
      return { people: hit.slice(0, 50), count: hit.length };
    },
  },
  {
    key: 'grow.record_details', app: 'crm', allowed: (ctx) => Object.values(DETAILS).some((d) => canAccess(ctx, 'crm', d.module, 'read')),
    description: 'Everything on one lead, contact, deal or client: contact details, owner, notes and the latest activity. Find its id with a search tool first.',
    input: input({ recordType: { type: 'string', enum: Object.keys(DETAILS) }, recordId: id }, ['recordType', 'recordId']),
    async run(tc, { recordType, recordId }) {
      const d = DETAILS[recordType];
      if (!d || !canAccess(tc.ctx, 'crm', d.module, 'read')) return { error: 'You do not have access to that.' };
      const [row] = await tc.strapi.entityService.findMany(d.uid, { filters: { $and: [{ organization: tc.orgId, id: Number(recordId) }, ...(recordType === 'deal' ? [visibleDeals(tc)] : [])] }, fields: d.fields, populate: OWNER, limit: 1 });
      if (!row) return { error: 'That record was not found.' };
      const log = await tc.strapi.entityService.findMany(ACTIVITY, { filters: { organization: tc.orgId, subjectType: d.subject, subjectId: row.id }, fields: ['action', 'summary', 'meta', 'createdAt'], sort: 'createdAt:desc', limit: 8 });
      const { assignedTo, ...fields } = row;
      return { recordType, ...fields, notes: clip(row.notes, 1500), owner: userLabel(assignedTo), recentActivity: log.map((a) => ({ at: a.createdAt, what: a.summary, note: clip(a.meta?.comment) })), count: 1 };
    },
  },
  {
    key: 'grow.find_contacts', app: 'crm', allowed: can('crm', 'contacts'),
    description: 'Search contacts (people) by name, company or email.',
    input: input({ query: query('Name, company or email.'), leadId: id, limit }),
    async run(tc, i) {
      const filters = { organization: tc.orgId, ...(i.leadId && { leadCompany: { id: i.leadId } }), ...(i.query && words(i.query, ['firstName', 'lastName', 'companyName', 'email'])) };
      const { rows, meta } = await list(tc, CONTACT, { filters, fields: ['firstName', 'lastName', 'jobTitle', 'companyName'], populate: { ...OWNER, leadCompany: { fields: ['companyName'] } }, sort: 'updatedAt:desc', limit: i.limit });
      return { contacts: rows.map((r) => ({ id: r.id, name: fullName(r), jobTitle: r.jobTitle || null, company: r.companyName || r.leadCompany?.companyName || null, leadId: r.leadCompany?.id || null, owner: userLabel(r.assignedTo) })), ...meta };
    },
  },
  {
    key: 'grow.find_deals', app: 'crm', allowed: can('crm', 'deals'),
    description: 'Search or list single deals by name, stage or company, with value, owner and close date.',
    input: input({ query: query('Part of the deal or company name.'), stage: { type: 'string', enum: ['discovery', 'prospect', 'proposal', 'negotiation', 'won', 'lost'] }, mine: { type: 'boolean' }, limit }),
    async run(tc, i) {
      const and = [{ organization: tc.orgId }, visibleDeals(tc)];
      if (i.stage) and.push({ stage: i.stage });
      if (i.mine) and.push({ assignedTo: { id: tc.user.id } });
      if (i.query) and.push({ $or: [{ name: { $containsi: i.query } }, { leadCompany: { companyName: { $containsi: i.query } } }, { clientAccount: { companyName: { $containsi: i.query } } }] });
      const { rows, meta } = await list(tc, DEAL, { filters: { $and: and }, fields: ['name', 'value', 'stage', 'priority', 'expectedCloseDate'], populate: { ...OWNER, leadCompany: { fields: ['companyName'] }, clientAccount: { fields: ['companyName'] } }, sort: 'updatedAt:desc', limit: i.limit });
      return { deals: rows.map((r) => ({ id: r.id, name: r.name, value: r.value == null ? null : Number(r.value), stage: r.stage, priority: r.priority || null, company: r.clientAccount?.companyName || r.leadCompany?.companyName || null, closes: day(r.expectedCloseDate), owner: userLabel(r.assignedTo) })), ...meta };
    },
  },
  {
    key: 'grow.find_clients', app: 'crm', allowed: can('crm', 'client_accounts'),
    description: 'Search or list client accounts (companies that already buy).',
    input: input({ query: query('Part of the company name.'), limit }),
    async run(tc, i) {
      const { rows, meta } = await list(tc, CLIENT, { filters: { organization: tc.orgId, ...(i.query && { companyName: { $containsi: i.query } }) }, fields: ['companyName', 'status', 'healthScore', 'contractEndDate'], populate: OWNER, sort: 'updatedAt:desc', limit: i.limit });
      return { clients: rows.map((r) => ({ id: r.id, company: r.companyName, status: r.status || null, health: r.healthScore ?? null, contractEnds: day(r.contractEndDate), owner: userLabel(r.assignedTo) })), ...meta };
    },
  },
  {
    key: 'grow.meetings', app: 'crm', allowed: can('crm', 'meetings'),
    description: 'Meetings in a period. Without dates: the next 7 days.',
    input: input({ from: RANGE_PROPS.from, to: RANGE_PROPS.to, mine: { type: 'boolean' }, limit }),
    async run(tc, i) {
      const r = i.from || i.to ? parseRange(i, tc) : { fromIso: new Date().toISOString(), toIso: new Date(Date.now() + 7 * 864e5).toISOString() };
      const filters = { organization: tc.orgId, startTime: { $gte: r.fromIso, $lt: r.toIso }, ...(i.mine && { assignedTo: { id: tc.user.id } }) };
      const { rows, meta } = await list(tc, MEETING, { filters, fields: ['title', 'startTime', 'endTime', 'status', 'meetingType', 'location'], populate: { ...OWNER, leadCompany: { fields: ['companyName'] }, clientAccount: { fields: ['companyName'] } }, sort: 'startTime:asc', limit: i.limit });
      return { timeZone: tc.timeZone, meetings: rows.map((m) => ({ id: m.id, title: m.title, start: new Date(m.startTime).toLocaleString('en-GB', { timeZone: tc.timeZone, dateStyle: 'medium', timeStyle: 'short' }), with: m.clientAccount?.companyName || m.leadCompany?.companyName || null, status: m.status, type: m.meetingType, where: m.location || null, owner: userLabel(m.assignedTo) })), ...meta };
    },
  },
  {
    key: 'grow.automations', app: 'crm', allowed: can('crm', 'leads'),
    description: 'Automations in Grow: name, whether they are on, how often they ran.',
    input: input({ query: query('Part of the name.'), limit }),
    async run(tc, i) {
      const { EVENTS } = require('../../../workflows/events');
      const { rows, meta } = await list(tc, 'api::workflow.workflow', { filters: { organization: tc.orgId, archived: { $ne: true }, ...(i.query && { name: { $containsi: i.query } }) }, fields: ['name', 'status', 'triggerEvent', 'runCount', 'lastRunAt'], sort: 'updatedAt:desc', limit: i.limit });
      return { automations: rows.map((w) => ({ id: w.id, name: w.name, on: w.status === 'active', startsWhen: EVENTS[w.triggerEvent] || null, runs: w.runCount || 0, lastRun: w.lastRunAt || null })), ...meta };
    },
  },
  {
    key: 'work.find_tasks', app: 'pm', allowed: can('pm', 'tasks'),
    description: 'Search tasks across the projects the user can see: by name, project, person, status or overdue.',
    input: input({ query: query('Part of the task name.'), projectId: id, assigneeUserId: id, status: { type: 'string', enum: ['SCHEDULED', 'IN_PROGRESS', 'INTERNAL_REVIEW', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] }, overdue: { type: 'boolean' }, limit }),
    async run(tc, i) {
      const and = [{ organization: tc.orgId }];
      if (isPmOrgMemberRole(tc.ctx) || !canAccess(tc.ctx, 'pm', 'tasks', 'manage')) {
        const seen = await tc.strapi.entityService.findMany(PROJECT, { filters: buildProjectListFiltersForUser(tc.ctx, tc.orgId, tc.user.id), fields: ['id'], limit: 2000 });
        and.push({ $or: [{ assignee: { id: tc.user.id } }, { projects: { id: { $in: seen.length ? seen.map((p) => p.id) : [0] } } }] });
      }
      if (i.query) and.push({ name: { $containsi: i.query } });
      if (i.projectId) and.push({ projects: { id: i.projectId } });
      if (i.assigneeUserId) and.push({ assignee: { id: i.assigneeUserId } });
      if (i.status) and.push({ status: i.status });
      if (i.overdue) and.push({ scheduledDate: { $lt: new Date().toISOString() }, status: { $notIn: ['COMPLETED', 'CANCELLED'] } });
      const { rows, meta } = await list(tc, TASK, { filters: { $and: and }, fields: ['name', 'status', 'priority', 'scheduledDate', 'estimatedHours'], populate: { assignee: { fields: ['username', 'firstName', 'lastName'] }, projects: { fields: ['name'] } }, sort: 'scheduledDate:asc', limit: i.limit });
      return { tasks: rows.map((t) => ({ id: t.id, name: t.name, status: t.status, priority: t.priority || null, due: day(t.scheduledDate), assignee: userLabel(t.assignee), project: t.projects?.[0]?.name || null })), ...meta };
    },
  },
  {
    key: 'work.team_capacity', app: 'pm', allowed: can('pm', 'tasks'),
    description: 'How full each person is per week: planned hours against available hours, days off. Managers see the team, members see themselves.',
    input: input({ weekStart: { type: 'string', maxLength: 10, description: 'A date in the first week, YYYY-MM-DD. Default this week.' }, weeks: { type: 'integer', minimum: 1, maximum: 4 } }),
    async run(tc, i) {
      const { data } = await ask(tc, 'api::capacity.capacity', 'plan', { weekStart: i.weekStart, weeks: i.weeks || 1 });
      const people = data.rows.slice(0, 60).map((r) => ({ userId: r.userId, name: r.name, weeks: r.cells.map((c) => ({ weekStart: c.weekStart, planned: c.allocated, available: c.capacity, percent: c.utilization, state: c.state, daysOff: c.daysOff, tasksWithoutHours: c.unestimated })), tasksWithoutDate: r.noDate.length }));
      return { people, count: people.length };
    },
  },
  {
    key: 'work.timesheet_hours', app: 'pm', allowed: can('pm', 'tasks'),
    description: 'Logged hours in a period by person, project or client, with billable hours.',
    input: input({ from: RANGE_PROPS.from, to: RANGE_PROPS.to, groupBy: { type: 'string', enum: ['person', 'project', 'client'] }, approvedOnly: { type: 'boolean', description: 'Default false: all logged hours.' } }, ['from', 'to']),
    async run(tc, i) {
      const { data, meta } = await ask(tc, 'api::timesheet.timesheet', 'report', { from: i.from, to: i.to, groupBy: i.groupBy || 'person', status: i.approvedOnly ? 'approved' : 'all' });
      return { from: i.from, to: i.to, totals: data.totals, rows: data.rows.slice(0, 40).map(({ key: _k, ...r }) => r), scope: meta.scope === 'own' ? 'only your own hours' : 'whole team', count: data.rows.length };
    },
  },
  {
    key: 'work.goals', app: 'pm', allowed: can('pm', 'projects'),
    description: 'Goals and how far along they are, with their key results.',
    input: input({ mine: { type: 'boolean' } }),
    async run(tc, i) {
      const { data } = await ask(tc, 'api::goal.goal', 'listObjectives', i.mine ? { mine: '1' } : {});
      return { goals: data.slice(0, 25).map((o) => ({ id: o.id, title: o.title, period: o.periodLabel || null, status: o.status, health: o.health || o.confidence || null, progress: o.progress ?? null, owner: o.owner?.name || null, keyResults: (o.keyResults || []).slice(0, 8).map((k) => ({ title: k.title, progress: k.progress ?? null, now: k.currentValue ?? null, target: k.targetValue ?? null })) })), count: data.length };
    },
  },
  {
    key: 'work.retainers', app: 'pm', allowed: can('pm', 'projects'),
    description: 'Client retainers for a month: hours included, used and left.',
    input: input({ month: { type: 'string', maxLength: 7, description: 'YYYY-MM, default this month.' } }),
    async run(tc, i) {
      const { data, meta } = await ask(tc, 'api::retainer.retainer', 'find', { month: i.month });
      return { month: meta.month, retainers: data.slice(0, 40).map((r) => ({ id: r.id, name: r.name, client: r.client?.name || null, active: r.active !== false, thisMonth: r.status })), count: data.length };
    },
  },
  {
    key: 'connect.chats', app: 'connect', allowed: () => true,
    description: 'Customer chats from WhatsApp, web chat, Instagram, email and SMS, newest first. Find one by customer name, or see who is waiting for an answer.',
    input: input({ search: query('Customer name, phone or words in the last message.'), status: { type: 'string', enum: ['open', 'pending', 'resolved'] }, scope: { type: 'string', enum: ['all', 'mine', 'unassigned'] }, limit }),
    async run(tc, i) {
      const { data, meta } = await ask(tc, 'api::connect.connect', 'listConversations', { search: i.search, status: i.status, scope: i.scope || 'all', pageSize: clampLimit(i.limit) });
      return { total: meta.pagination.total, chats: data.map((c) => ({ id: c.id, customer: fullName(c.contact) || 'Unknown', contactId: c.contact?.id || null, on: c.channel?.type || null, status: c.status, unread: c.unreadCount || 0, lastMessage: clip(c.lastMessagePreview, 140), lastAt: c.lastMessageAt, assignee: userLabel(c.assignee) })), count: data.length };
    },
  },
  {
    key: 'connect.read_chat', app: 'connect', allowed: () => true,
    description: 'The latest messages in one chat. Read it before writing a reply.',
    input: input({ conversationId: id }, ['conversationId']),
    async run(tc, i) {
      const [chat, msgs] = [await ask(tc, 'api::connect.connect', 'getConversation', {}, { id: i.conversationId }), await ask(tc, 'api::connect.connect', 'listMessages', { pageSize: 20 }, { id: i.conversationId })];
      return { id: chat.data.id, customer: fullName(chat.data.contact) || 'Unknown', on: chat.data.channel?.type || null, status: chat.data.status, messages: msgs.data.map((m) => ({ from: m.direction === 'inbound' ? 'customer' : m.sender === 'ai' ? 'AI' : userLabel(m.sentBy) || 'us', text: clip(m.body, 600) || `[${m.type}]`, at: m.sentAt || m.createdAt })), count: msgs.data.length };
    },
  },
];
