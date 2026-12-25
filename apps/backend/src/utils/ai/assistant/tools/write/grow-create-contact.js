'use strict';

/** grow.create_contact: a new contact. Honours the Free-plan contact limit like POST /contacts. */

const { AiError } = require('@webfudge/ai');
const { hasWrite, appIsFull, orgRecord, undoWindowMs, sameInstant, invalid } = require('./common');
const { contactAllowance, contactLimitMessage } = require('../../../../saas-plans');

const CONTACT_UID = 'api::contact.contact';
const LEAD_UID = 'api::lead-company.lead-company';

const schema = {
  properties: {
    firstName: { type: 'string', required: true, maxLength: 80 },
    lastName: { type: 'string', required: true, maxLength: 80 },
    email: { type: 'string', format: 'email', maxLength: 160 },
    phone: { type: 'string', maxLength: 40 },
    jobTitle: { type: 'string', maxLength: 100 },
    companyName: { type: 'string', maxLength: 160 },
    leadCompanyId: { type: 'integer', min: 1, description: 'Optional: id of an existing lead to link this contact to' },
    notes: { type: 'string', maxLength: 1000 },
  },
};


module.exports = (strapi) => {
  const capacity = async (orgId) => {
    const { limit, remaining } = await contactAllowance(strapi, orgId);
    if (remaining < 1) throw new AiError(contactLimitMessage(limit), { code: 'PLAN_CONTACT_LIMIT', status: 402, details: { limit } });
  };
  return {
    key: 'grow.create_contact',
    action: 'grow.contact.create',
    app: 'crm',
    label: 'create a contact',
    permission: { app: 'crm', module: 'contacts', access: 'write' },
    description: 'Propose a new contact. Nothing is created until the user confirms the card shown in chat.',
    schema,

    async canWrite(actor, _input, orgId) {
      return hasWrite(actor, 'crm', 'contacts') && (await appIsFull(strapi, orgId, 'crm'));
    },

    async preview(input, { orgId }) {
      await capacity(orgId);
      const warnings = [];
      let lead = null;
      if (input.leadCompanyId) {
        lead = await orgRecord(strapi, LEAD_UID, input.leadCompanyId, orgId);
        if (!lead) throw invalid('That lead was not found in your organization.', { field: 'leadCompanyId' });
      }
      if (input.email) {
        const dup = await strapi.entityService.findMany(CONTACT_UID, { filters: { organization: orgId, email: input.email }, fields: ['firstName', 'lastName'], limit: 1 });
        if (dup.length) warnings.push(`A contact with this email already exists: ${dup[0].firstName} ${dup[0].lastName}`);
      }
      return {
        title: 'New contact',
        summary: `Create contact ${input.firstName} ${input.lastName}`,
        fields: [
          ['Name', `${input.firstName} ${input.lastName}`],
          ['Email', input.email],
          ['Phone', input.phone],
          ['Job title', input.jobTitle],
          ['Company', input.companyName],
          ['Linked lead', lead ? lead.companyName : null],
          ['Notes', input.notes],
        ]
          .filter(([, v]) => v)
          .map(([label, value]) => ({ label, value })),
        warnings,
      };
    },

    async execute(input, { orgId, userId }) {
      await capacity(orgId);
      const { leadCompanyId, ...rest } = input;
      const data = { ...rest, organization: orgId, assignedTo: userId };
      if (leadCompanyId) {
        if (!(await orgRecord(strapi, LEAD_UID, leadCompanyId, orgId))) throw new Error('Lead not found.');
        data.leadCompany = leadCompanyId;
      }
      const contact = await strapi.entityService.create(CONTACT_UID, { data });
      const fresh = await strapi.entityService.findOne(CONTACT_UID, contact.id);
      const name = `${contact.firstName} ${contact.lastName}`;
      return {
        result: { id: contact.id, name, app: 'crm', url: `/sales/contacts/${contact.id}` },
        undoData: { contactId: contact.id, updatedAt: fresh.updatedAt },
        subject: leadCompanyId ? { type: 'lead_company', id: leadCompanyId } : undefined,
        summary: `Created contact ${name}`,
      };
    },

    async undo({ contactId, updatedAt }, { orgId, record }) {
      if (Date.now() - new Date(record.executedAt).getTime() > undoWindowMs()) throw new AiError('The undo window for this contact has passed.', { code: 'AI_UNDO_EXPIRED', status: 409 });
      const row = await orgRecord(strapi, CONTACT_UID, contactId, orgId);
      if (!row) return;
      if (!sameInstant(row.updatedAt, updatedAt)) throw new AiError('This contact was edited after it was created, so it was not removed.', { code: 'AI_UNDO_CHANGED', status: 409 });
      await strapi.entityService.delete(CONTACT_UID, contactId);
    },
  };
};
