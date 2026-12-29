'use strict';

/**
 * grow.create_lead: a new lead (Grow lead company). Mirrors POST /lead-companies minus anything
 * with side effects outside the record: no workflow events, no notifications, no outreach.
 */

const { AiError } = require('@webfudge/ai');
const { hasWrite, appIsFull, undoWindowMs, sameInstant } = require('./common');
const { applyAssignmentOnCreate } = require('../../../../lead-assignment');

const LEAD_UID = 'api::lead-company.lead-company';

const schema = {
  properties: {
    companyName: { type: 'string', required: true, maxLength: 160, description: 'Company or lead name' },
    email: { type: 'string', format: 'email', maxLength: 160 },
    phone: { type: 'string', maxLength: 40 },
    website: { type: 'string', maxLength: 200 },
    industry: { type: 'string', maxLength: 80 },
    city: { type: 'string', maxLength: 80 },
    source: { type: 'string', maxLength: 60, description: 'Where the lead came from, for example "Referral"' },
    notes: { type: 'string', maxLength: 1000 },
  },
};

module.exports = (strapi) => ({
  key: 'grow.create_lead',
  action: 'grow.lead.create',
  app: 'crm',
  label: 'create a lead',
  permission: { app: 'crm', module: 'leads', access: 'write' },
  description: 'Propose a new lead. Nothing is created until the user confirms the card shown in chat.',
  schema,

  async canWrite(actor, _input, orgId) {
    return hasWrite(actor, 'crm', 'leads') && (await appIsFull(strapi, orgId, 'crm'));
  },

  async preview(input, { orgId }) {
    const warnings = [];
    if (input.email) {
      const dup = await strapi.entityService.findMany(LEAD_UID, { filters: { organization: orgId, email: input.email }, fields: ['companyName'], limit: 1 });
      if (dup.length) warnings.push(`A lead with this email already exists: ${dup[0].companyName}`);
    }
    return {
      title: 'New lead',
      summary: `Create lead "${input.companyName}"`,
      fields: [
        ['Company', input.companyName],
        ['Email', input.email],
        ['Phone', input.phone],
        ['Website', input.website],
        ['Industry', input.industry],
        ['City', input.city],
        ['Source', input.source],
        ['Notes', input.notes],
        ['Status', 'New'],
      ]
        .filter(([, v]) => v)
        .map(([label, value]) => ({ label, value })),
      warnings,
    };
  },

  async execute(input, { orgId, userId }) {
    const data = { ...input, organization: orgId, status: 'NEW', assignedTo: userId };
    await applyAssignmentOnCreate(strapi, orgId, data, { explicitOwner: true, fallbackUserId: userId }); // first-contact SLA only
    const lead = await strapi.entityService.create(LEAD_UID, { data });
    const fresh = await strapi.entityService.findOne(LEAD_UID, lead.id);
    return {
      result: { id: lead.id, companyName: lead.companyName, app: 'crm', url: `/sales/lead-companies/${lead.id}` },
      undoData: { leadId: lead.id, updatedAt: fresh.updatedAt },
      subject: { type: 'lead_company', id: lead.id },
      summary: `Created lead "${lead.companyName}"`,
    };
  },

  async undo({ leadId, updatedAt }, { orgId, record }) {
    if (Date.now() - new Date(record.executedAt).getTime() > undoWindowMs()) throw new AiError('The undo window for this lead has passed.', { code: 'AI_UNDO_EXPIRED', status: 409 });
    const lead = await strapi.entityService.findOne(LEAD_UID, leadId, { populate: { organization: { fields: ['id'] } } });
    if (!lead || String(lead.organization?.id) !== String(orgId)) return; // already gone
    if (!sameInstant(lead.updatedAt, updatedAt)) throw new AiError('This lead was edited after it was created, so it was not removed.', { code: 'AI_UNDO_CHANGED', status: 409 });
    await strapi.entityService.delete(LEAD_UID, leadId);
  },
});


