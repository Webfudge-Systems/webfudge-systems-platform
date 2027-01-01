import { createBillingService } from '@webfudge/ui';
import strapiClient from './strapiClient';
import clientAccountService from './api/clientAccountService';
import leadCompanyService from './api/leadCompanyService';
import { isConvertedLeadCompany } from './dealFormOptions';

/** The shared billing pages (editor, details) talk to the server through Grow's signed-in client. */
export const billingService = createBillingService((path, { method, body }) =>
  strapiClient.request(path, { method, ...(body ? { body: { data: body } } : {}) })
);

const asAddress = (c) => [c.address, [c.city, c.state, c.zipCode].filter(Boolean).join(', ')].filter(Boolean).join('\n');

/** Who a quote can be for: clients and customers first, then open leads. */
export async function quoteRecipients() {
  const [people, leads] = await Promise.all([
    billingService.customers().catch(async () => {
      // Someone who writes quotes may not have invoice access; the client list is enough for them.
      const res = await clientAccountService.getAll({ 'pagination[pageSize]': 200 }).catch(() => ({ data: [] }));
      return { grow: true, readOnly: true, data: (res.data || []).map((c) => ({ id: `client-${c.id}`, clientId: c.id, isClient: true, name: '', company: c.companyName, email: c.email, phone: c.phone, gstin: c.gstin, billingAddress: asAddress(c) })) };
    }),
    leadCompanyService.getAll({ sort: 'companyName:asc', 'pagination[pageSize]': 200, populate: ['convertedAccount', 'contacts'] }).catch(() => ({ data: [] })),
  ]);
  const open = (leads.data || []).filter((l) => !isConvertedLeadCompany(l));
  return {
    ...people,
    data: [
      ...people.data,
      ...open.map((l) => {
        const contact = (l.contacts || []).find((c) => c.isPrimaryContact) || l.contacts?.[0];
        return { id: `lead-${l.id}`, lead: l.id, company: l.companyName, name: contact ? [contact.firstName, contact.lastName].filter(Boolean).join(' ') : '', email: l.email || contact?.email || '', phone: l.phone || contact?.phone || '', gstin: '', billingAddress: asAddress(l) };
      }),
    ],
  };
}
