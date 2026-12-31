import { Briefcase, Building2, User, Users } from 'lucide-react';
import { Badge, ownerDisplayFromUser } from '@webfudge/ui';
import { formatCurrency, formatDate } from '@webfudge/utils';
import {
  fetchGlobalActivityFeed,
  fetchLeadCompanyComments,
  fetchDealComments,
  fetchContactComments,
  fetchClientAccountComments,
  addLeadCompanyComment,
  addDealComment,
  addContactComment,
  addClientAccountComment,
} from './api/crmActivityService';
import clientAccountService from './api/clientAccountService';
import contactService from './api/contactService';
import dealService from './api/dealService';
import leadCompanyService from './api/leadCompanyService';
import { stageLabel } from './dealFormOptions';
import { canWriteCRM } from './rbac';

const LIMIT = 100;

const record = (res) => res?.data ?? res ?? {};
const words = (s) => String(s || '').replace(/[_-]+/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
const owner = (user) => (user ? ownerDisplayFromUser(user).label : 'Nobody yet');
const money = (v) => (Number(v) > 0 ? formatCurrency(Number(v)) : null);
const pill = (label) => (label ? <Badge size="sm">{label}</Badge> : null);
const email = (v) => ({ label: 'Email', value: v, href: v ? `mailto:${v}` : undefined });
const phone = (v) => ({ label: 'Phone', value: v, href: v ? `tel:${v}` : undefined });

/** The records people can talk about in Grow, for the shared ThreadsInbox. */
export const THREAD_KINDS = {
  lead_company: {
    label: 'Lead',
    plural: 'Leads',
    icon: Building2,
    tint: 'bg-sky-soft text-sky-ink',
    href: (id) => `/sales/lead-companies/${id}`,
    fetchMessages: (id) => fetchLeadCompanyComments({ leadCompanyId: id, limit: LIMIT }),
    addMessage: (id, message) => addLeadCompanyComment({ leadCompanyId: id, ...message }),
    canReply: () => canWriteCRM('leads'),
    fetchDetails: async (id) => {
      const [res, statuses] = await Promise.all([leadCompanyService.getOne(id), leadCompanyService.getStatuses().catch(() => [])]);
      const lead = record(res);
      const status = statuses.find((s) => String(s.value).toUpperCase() === String(lead.status).toUpperCase());
      return [
        { label: 'Status', value: pill(status?.label || words(lead.status)) },
        { label: 'Owner', value: owner(lead.assignedTo) },
        { label: 'Deal value', value: money(lead.dealValue) },
        { label: 'Next connect', value: formatDate(lead.nextConnectDate) },
        email(lead.email),
        phone(lead.phone),
      ];
    },
  },
  deal: {
    label: 'Deal',
    plural: 'Deals',
    icon: Briefcase,
    tint: 'bg-sage text-sage-ink',
    href: (id) => `/sales/deals/${id}`,
    fetchMessages: (id) => fetchDealComments({ dealId: id, limit: LIMIT }),
    addMessage: (id, message) => addDealComment({ dealId: id, ...message }),
    canReply: () => canWriteCRM('deals'),
    fetchDetails: async (id) => {
      const deal = record(await dealService.getOne(id));
      const stage = deal.pipeline?.stages?.find?.((s) => s.key === deal.pipelineStageKey);
      return [
        { label: 'Stage', value: pill(stage?.name || stage?.label || (deal.stage && stageLabel(deal.stage))) },
        { label: 'Value', value: money(deal.value) },
        { label: 'Owner', value: owner(deal.assignedTo) },
        { label: 'Closes', value: formatDate(deal.expectedCloseDate) },
        { label: 'Company', value: deal.leadCompany?.companyName || deal.clientAccount?.companyName },
      ];
    },
  },
  contact: {
    label: 'Contact',
    plural: 'Contacts',
    icon: User,
    tint: 'bg-sand-soft text-sand-ink',
    href: (id) => `/sales/contacts/${id}`,
    fetchMessages: (id) => fetchContactComments({ contactId: id, limit: LIMIT }),
    addMessage: (id, message) => addContactComment({ contactId: id, ...message }),
    canReply: () => canWriteCRM('contacts'),
    fetchDetails: async (id) => {
      const contact = record(await contactService.getOne(id));
      return [
        { label: 'Status', value: pill(words(contact.status)) },
        { label: 'Company', value: contact.leadCompany?.companyName || contact.clientAccount?.companyName || contact.companyName },
        { label: 'Role', value: contact.jobTitle },
        { label: 'Owner', value: owner(contact.assignedTo) },
        email(contact.email),
        phone(contact.phone),
      ];
    },
  },
  client_account: {
    label: 'Client',
    plural: 'Clients',
    icon: Users,
    href: (id) => `/clients/accounts/${id}`,
    fetchMessages: (id) => fetchClientAccountComments({ clientAccountId: id, limit: LIMIT }),
    addMessage: (id, message) => addClientAccountComment({ clientAccountId: id, ...message }),
    canReply: () => canWriteCRM('client_accounts'),
    fetchDetails: async (id) => {
      const client = record(await clientAccountService.getOne(id));
      return [
        { label: 'Status', value: pill(words(client.status)) },
        { label: 'Owner', value: owner(client.assignedTo) },
        { label: 'Contract ends', value: formatDate(client.contractEndDate) },
        email(client.email),
        phone(client.phone),
      ];
    },
  },
};

const SUBJECT_TYPES = Object.keys(THREAD_KINDS).join(',');

/** Comments on Grow records only; task and project comments belong to Work. */
export const fetchThreadsFeed = ({ limit, start }) => fetchGlobalActivityFeed({ limit, start, type: 'comment', subjectTypes: SUBJECT_TYPES });
