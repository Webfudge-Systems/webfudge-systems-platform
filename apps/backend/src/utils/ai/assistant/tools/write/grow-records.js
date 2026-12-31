'use strict';

/** Grow: change leads, contacts and deals, add many leads at once, and create deals, meetings and notes. */

const { AiError } = require('@webfudge/ai');
const { canAccess } = require('../../../../rbac');
const { applyAssignmentOnCreate } = require('../../../../lead-assignment');
const { leadStatusKeys } = require('../../../../crm-pipeline');
const { zonedTime } = require('../common');
const { timeZone } = require('../../limits');
const { runController } = require('../../run-controller');
const { hasWrite, appIsFull, orgRecord, invalid } = require('./common');
const { editTool, removeCreated, assertUndoWindow, teammate, nameOf, sentence, money, rows } = require('./edit-tool');

const LEAD = 'api::lead-company.lead-company';
const CONTACT = 'api::contact.contact';
const DEAL = 'api::deal.deal';
const CLIENT = 'api::client-account.client-account';
const MEETING = 'api::meeting.meeting';
const ACTIVITY = 'api::crm-activity.crm-activity';
const STAGES = ['discovery', 'prospect', 'proposal', 'negotiation', 'won', 'lost'];
const PRIORITIES = ['low', 'medium', 'high'];

const text = (maxLength, description) => ({ type: 'string', maxLength, ...(description ? { description } : {}) });
const email = { type: 'string', format: 'email', maxLength: 160 };
const date = (description) => ({ type: 'string', format: 'date', description: description || 'YYYY-MM-DD' });
const id = (description) => ({ type: 'integer', min: 1, description });
const owner = { schema: id('Teammate user id. Managers only'), label: 'Owner' };
const contactName = (c) => [c.firstName, c.lastName].filter(Boolean).join(' ');
const day = (v) => String(v).slice(0, 10);

const updateLead = (strapi) => editTool(strapi, {
  key: 'grow.update_lead', action: 'grow.lead.update', label: 'update a lead', noun: 'lead', module: 'leads', uid: LEAD, idField: 'leadId', subjectType: 'lead_company',
  description: 'Propose changes to a lead: status, owner, contact details, next follow-up date or notes. The user confirms on a card.',
  title: (r) => r.companyName, url: (n) => `/sales/lead-companies/${n}`,
  fields: {
    companyName: { schema: text(160), label: 'Company' },
    status: { schema: text(40, 'For example NEW, CONTACTED, QUALIFIED, LOST'), label: 'Status', format: sentence },
    ownerUserId: owner,
    nextConnectDate: { schema: date('Next follow-up, YYYY-MM-DD'), label: 'Next follow-up', format: day },
    email: { schema: email, label: 'Email' }, phone: { schema: text(40), label: 'Phone' }, website: { schema: text(200), label: 'Website' }, industry: { schema: text(80), label: 'Industry' },
    city: { schema: text(80), label: 'City' }, source: { schema: text(60), label: 'Source' }, notes: { schema: text(2000, 'Replaces the current notes'), label: 'Notes', long: true },
  },
  async check(input, _row, { orgId }) {
    if (!input.status) return;
    const allowed = await leadStatusKeys(strapi, orgId);
    const wanted = input.status.toUpperCase().replace(/\s+/g, '_');
    if (!allowed.includes(wanted)) throw invalid(`status must be one of ${allowed.join(', ')}`, { field: 'status' });
  },
});

const updateContact = (strapi) => editTool(strapi, {
  key: 'grow.update_contact', action: 'grow.contact.update', label: 'update a contact', noun: 'contact', module: 'contacts', uid: CONTACT, idField: 'contactId', subjectType: 'contact',
  description: 'Propose changes to a contact. The user confirms on a card.',
  title: contactName, url: (n) => `/sales/contacts/${n}`,
  fields: {
    firstName: { schema: text(80), label: 'First name' }, lastName: { schema: text(80), label: 'Last name' }, email: { schema: email, label: 'Email' }, phone: { schema: text(40), label: 'Phone' },
    jobTitle: { schema: text(100), label: 'Job title' }, companyName: { schema: text(160), label: 'Company' }, ownerUserId: owner, notes: { schema: text(2000, 'Replaces the current notes'), label: 'Notes', long: true },
  },
});

const updateDeal = (strapi) => editTool(strapi, {
  key: 'grow.update_deal', action: 'grow.deal.update', label: 'update a deal', noun: 'deal', module: 'deals', uid: DEAL, idField: 'dealId', subjectType: 'deal',
  description: 'Propose changes to a deal: move its stage (won and lost included), value, priority, close date or owner. The user confirms on a card.',
  title: (r) => r.name, url: (n) => `/sales/deals/${n}`,
  fields: {
    name: { schema: text(200), label: 'Deal' }, stage: { schema: { type: 'string', enum: STAGES }, label: 'Stage', format: sentence }, value: { schema: { type: 'number', min: 0, max: 1e12 }, label: 'Value', format: money },
    priority: { schema: { type: 'string', enum: PRIORITIES }, label: 'Priority', format: sentence }, expectedCloseDate: { schema: date(), label: 'Expected close', format: day }, ownerUserId: owner,
    lostReason: { schema: text(300, 'Only when the stage is lost'), label: 'Why it was lost', long: true }, notes: { schema: text(2000, 'Replaces the current notes'), label: 'Notes', long: true },
  },
});

const MAX_BULK = 50;
const createLeads = (strapi) => {
  /** Leads that are not in the workspace yet (matched on email) and appear once in the list. */
  async function fresh(leads, orgId) {
    const emails = leads.map((l) => l.email).filter(Boolean);
    const known = emails.length ? await strapi.entityService.findMany(LEAD, { filters: { organization: orgId, email: { $in: emails } }, fields: ['email'], limit: 500 }) : [];
    const seen = new Set(known.map((k) => String(k.email).toLowerCase()));
    return leads.filter((l) => !l.email || (!seen.has(l.email) && seen.add(l.email)));
  }
  return {
    key: 'grow.create_leads', action: 'grow.lead.create_many', app: 'crm', label: 'create several leads', permission: { app: 'crm', module: 'leads', access: 'write' },
    description: `Propose 2 to ${MAX_BULK} new leads in one go, for example from a list the user pasted. One card confirms them all.`,
    schema: { properties: { leads: { type: 'array', required: true, minItems: 2, maxItems: MAX_BULK, items: { type: 'object', required: true, properties: { companyName: { type: 'string', required: true, maxLength: 160 }, email, phone: text(40), website: text(200), industry: text(80), city: text(80), source: text(60), notes: text(500) } } } } },
    canWrite: async (actor, _i, orgId) => hasWrite(actor, 'crm', 'leads') && (await appIsFull(strapi, orgId, 'crm')),
    async preview({ leads }, { orgId }) {
      const add = await fresh(leads, orgId);
      if (!add.length) throw invalid('All of these leads are already in Grow.');
      const skipped = leads.length - add.length;
      return {
        title: 'New leads', summary: `Create ${add.length} ${add.length === 1 ? 'lead' : 'leads'}`,
        fields: [...add.slice(0, 8).map((l, i) => ({ label: `${i + 1}. ${l.companyName}`, value: l.email || l.phone || l.city || 'No contact details' })), ...(add.length > 8 ? [{ label: 'And more', value: `${add.length - 8} others` }] : [])],
        warnings: skipped ? [`${skipped} already in Grow or listed twice, left out.`] : [],
      };
    },
    async execute({ leads }, { orgId, userId }) {
      const made = [];
      for (const lead of await fresh(leads, orgId)) {
        const data = { ...lead, organization: orgId, status: 'NEW', assignedTo: userId };
        await applyAssignmentOnCreate(strapi, orgId, data, { explicitOwner: true, fallbackUserId: userId });
        const row = await strapi.entityService.create(LEAD, { data });
        made.push({ id: row.id, updatedAt: (await strapi.entityService.findOne(LEAD, row.id)).updatedAt });
      }
      return { result: { name: `${made.length} leads`, app: 'crm', url: '/sales/lead-companies' }, undoData: { made }, summary: `Created ${made.length} leads` };
    },
    async undo({ made }, ctx) {
      assertUndoWindow(ctx.record);
      let kept = 0;
      for (const m of made) await removeCreated(strapi, LEAD, m, ctx).catch(() => { kept += 1; });
      if (kept === made.length) throw new AiError('These leads were edited since, so they were kept.', { code: 'AI_UNDO_CHANGED', status: 409 });
    },
  };
};

/** The lead, client or contact a new record points at: must be in this organization. */
async function linked(strapi, orgId, input) {
  const get = async (uid, key, noun) => {
    if (!input[key]) return null;
    const row = await orgRecord(strapi, uid, input[key], orgId);
    if (!row) throw invalid(`That ${noun} was not found.`, { field: key });
    return row;
  };
  return { lead: await get(LEAD, 'leadId', 'lead'), client: await get(CLIENT, 'clientId', 'client'), contact: await get(CONTACT, 'contactId', 'contact'), deal: await get(DEAL, 'dealId', 'deal') };
}
const about = (l) => l.lead?.companyName || l.client?.companyName;

const createDeal = (strapi) => ({
  key: 'grow.create_deal', action: 'grow.deal.create', app: 'crm', label: 'create a deal', permission: { app: 'crm', module: 'deals', access: 'write' },
  description: 'Propose a new deal, linked to a lead or client when there is one. The user confirms on a card.',
  schema: { properties: { name: { type: 'string', required: true, maxLength: 200 }, value: { type: 'number', min: 0, max: 1e12 }, stage: { type: 'string', enum: STAGES, default: 'discovery' }, priority: { type: 'string', enum: PRIORITIES, default: 'medium' }, expectedCloseDate: date(), leadId: id(), clientId: id(), contactId: id(), ownerUserId: id('Teammate user id. Managers only'), notes: text(2000) } },
  canWrite: async (actor, _i, orgId) => hasWrite(actor, 'crm', 'deals') && (await appIsFull(strapi, orgId, 'crm')),
  async preview(input, { orgId, actor }) {
    const l = await linked(strapi, orgId, input);
    if (input.ownerUserId && !canAccess(actor.ctx, 'crm', 'deals', 'manage')) throw new AiError('Only managers can create a deal for someone else.', { code: 'AI_ACTION_FORBIDDEN', status: 403 });
    const who = input.ownerUserId ? nameOf(await teammate(strapi, orgId, input.ownerUserId)) : 'You';
    return { title: 'New deal', summary: `Create deal "${input.name}"`, warnings: [], fields: rows([['Deal', input.name], ['For', about(l)], ['Contact', l.contact && contactName(l.contact)], ['Value', input.value === undefined ? null : money(input.value)], ['Stage', sentence(input.stage)], ['Priority', sentence(input.priority)], ['Expected close', input.expectedCloseDate], ['Owner', who], ['Notes', input.notes]]) };
  },
  async execute(input, { orgId, userId, actor }) {
    await linked(strapi, orgId, input);
    const { leadId, clientId, contactId, ownerUserId, ...rest } = input;
    const out = await runController(strapi, DEAL, 'create', { state: actor.ctx.state, body: { ...rest, assignedTo: ownerUserId || userId, ...(leadId && { leadCompany: leadId }), ...(clientId && { clientAccount: clientId }), ...(contactId && { contact: contactId }) } });
    const row = await strapi.entityService.findOne(DEAL, out.data.id);
    return { result: { id: row.id, name: row.name, app: 'crm', url: `/sales/deals/${row.id}` }, undoData: { id: row.id, updatedAt: row.updatedAt }, subject: { type: 'deal', id: row.id }, summary: `Created deal "${row.name}"` };
  },
  undo: (undoData, ctx) => removeCreated(strapi, DEAL, undoData, ctx),
});

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const createMeeting = (strapi) => {
  const times = (input) => {
    if (!TIME.test(input.time)) throw invalid('time must be 24-hour HH:MM', { field: 'time' });
    const start = zonedTime(input.date, input.time, timeZone());
    return { start, end: new Date(start.getTime() + (input.durationMinutes || 30) * 60000) };
  };
  return {
    key: 'grow.create_meeting', action: 'grow.meeting.create', app: 'crm', label: 'create a meeting', permission: { app: 'crm', module: 'meetings', access: 'write' },
    description: 'Propose a meeting with a lead or client in the Grow calendar. Needs leadId or clientId. It does not email an invite. The user confirms on a card.',
    schema: { properties: { title: { type: 'string', required: true, maxLength: 200 }, date: { ...date(), required: true }, time: { type: 'string', required: true, maxLength: 5, description: '24-hour HH:MM in the organization time zone' }, durationMinutes: { type: 'integer', min: 5, max: 600, default: 30 }, meetingType: { type: 'string', enum: ['discovery', 'demo', 'follow_up', 'check_in', 'review', 'internal', 'other'], default: 'follow_up' }, leadId: id(), clientId: id(), contactId: id(), dealId: id(), location: text(300, 'Address or video link'), agenda: text(2000) } },
    canWrite: async (actor, _i, orgId) => hasWrite(actor, 'crm', 'meetings') && (await appIsFull(strapi, orgId, 'crm')),
    async preview(input, { orgId }) {
      const l = await linked(strapi, orgId, input);
      if (!l.lead && !l.client) throw invalid('A meeting needs a lead or a client. Ask who it is with.', { field: 'leadId' });
      const { start } = times(input);
      return { title: 'New meeting', summary: `Schedule "${input.title}"`, warnings: start < new Date() ? ['This time is in the past.'] : [], fields: rows([['Meeting', input.title], ['With', about(l)], ['Contact', l.contact && contactName(l.contact)], ['When', `${input.date}, ${input.time}`], ['Length', `${input.durationMinutes} minutes`], ['Type', sentence(input.meetingType)], ['Where', input.location], ['Agenda', input.agenda]]) };
    },
    async execute(input, { orgId, userId, actor }) {
      await linked(strapi, orgId, input);
      const { start, end } = times(input);
      const { date: _d, time: _t, durationMinutes: _m, leadId, clientId, contactId, dealId, ...rest } = input;
      const out = await runController(strapi, MEETING, 'create', { state: actor.ctx.state, body: { ...rest, startTime: start.toISOString(), endTime: end.toISOString(), organizer: userId, assignedTo: userId, ...(leadId && { leadCompany: leadId }), ...(clientId && { clientAccount: clientId }), ...(contactId && { contact: contactId }), ...(dealId && { deal: dealId }) } });
      const row = await strapi.entityService.findOne(MEETING, out.data.id);
      return { result: { id: row.id, name: row.title, app: 'crm', url: `/meetings/${row.id}` }, undoData: { id: row.id, updatedAt: row.updatedAt }, subject: { type: 'meeting', id: row.id }, summary: `Scheduled "${row.title}"` };
    },
    undo: (undoData, ctx) => removeCreated(strapi, MEETING, undoData, ctx),
  };
};

const NOTE_ON = {
  lead: { uid: LEAD, param: 'leadCompanyId', module: ['crm', 'leads'], url: (n) => `/sales/lead-companies/${n}`, name: (r) => r.companyName },
  contact: { uid: CONTACT, param: 'contactId', module: ['crm', 'contacts'], url: (n) => `/sales/contacts/${n}`, name: contactName },
  deal: { uid: DEAL, param: 'dealId', module: ['crm', 'deals'], url: (n) => `/sales/deals/${n}`, name: (r) => r.name },
  client: { uid: CLIENT, param: 'clientAccountId', module: ['crm', 'client_accounts'], url: (n) => `/clients/accounts/${n}`, name: (r) => r.companyName },
};
const addNote = (strapi) => {
  const target = async (input, orgId) => {
    const row = await orgRecord(strapi, NOTE_ON[input.recordType].uid, input.recordId, orgId);
    if (!row) throw invalid(`That ${input.recordType} was not found.`, { field: 'recordId' });
    return row;
  };
  return {
    key: 'grow.add_note', action: 'grow.note.create', app: 'crm', label: 'add a note', permission: { app: 'crm', module: 'leads', access: 'write' },
    description: 'Propose a note on the timeline of a lead, contact, deal or client, for example a call summary. Teammates can see it, the customer cannot.',
    schema: { properties: { recordType: { type: 'string', required: true, enum: Object.keys(NOTE_ON) }, recordId: { ...id(), required: true }, note: { type: 'string', required: true, maxLength: 4000 } } },
    canWrite: async (actor, input, orgId) => hasWrite(actor, ...(NOTE_ON[input?.recordType]?.module || ['crm', 'leads'])) && (await appIsFull(strapi, orgId, 'crm')),
    async preview(input, { orgId }) {
      const row = await target(input, orgId);
      return { verb: 'add', title: 'New note', summary: `On ${NOTE_ON[input.recordType].name(row)}`, fields: [{ label: 'Note', value: input.note }], warnings: [] };
    },
    async execute(input, { orgId, actor }) {
      const t = NOTE_ON[input.recordType];
      const row = await target(input, orgId);
      const out = await runController(strapi, ACTIVITY, 'addComment', { state: actor.ctx.state, body: { [t.param]: row.id, comment: input.note } });
      return { result: { id: row.id, name: t.name(row), app: 'crm', url: t.url(row.id) }, undoData: { id: out.data.id }, subject: { type: { lead: 'lead_company', client: 'client_account' }[input.recordType] || input.recordType, id: row.id }, summary: `Added a note on "${t.name(row)}"` };
    },
    undo: (undoData, ctx) => removeCreated(strapi, ACTIVITY, undoData, ctx),
  };
};

module.exports = [updateLead, updateContact, updateDeal, createLeads, createDeal, createMeeting, addNote];
