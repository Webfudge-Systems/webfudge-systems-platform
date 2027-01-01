'use strict';

/**
 * Who an organization can bill. Fudge Invoice keeps customers; Fudge Grow keeps clients. When the organization has
 * both, they are one list: every client can be billed, and a customer may also be a client (linked, details shared)
 * or stay a customer only. Ids: '12' is a customer, 'client-34' a client that has no billing details saved yet.
 */

const { isSaas } = require('./platform');
const { getOrgAccess } = require('./saas-access');
const { orgIdFromRelation } = require('./content-api-helpers');

const CUSTOMER = 'api::invoice-customer.invoice-customer';
const CLIENT = 'api::client-account.client-account';
const CONTACT = 'api::contact.contact';
const MAX = 2000;

const text = (v) => String(v ?? '').trim();
const open = (access, app) => ['full', 'read_only'].includes(access[app]?.access);

/** Which of the two apps this organization has. Internal deployments have everything. */
async function billingApps(strapi, orgId) {
  if (!isSaas()) return { grow: true, invoice: true };
  const access = await getOrgAccess(strapi, orgId);
  return { grow: open(access, 'crm'), invoice: open(access, 'invoice') };
}

const clientAddress = (c) => [text(c.address), [c.city, c.state, c.zipCode, c.country].map(text).filter(Boolean).join(', ')].filter(Boolean).join('\n');

function contactName(client) {
  const list = Array.isArray(client?.contacts) ? client.contacts : [];
  const c = list.find((x) => x.isPrimaryContact) || list[0];
  return c ? [c.firstName, c.lastName].map(text).filter(Boolean).join(' ') : '';
}

/**
 * Gives clients their contact people. The relation is only defined on the contact's side, so populating it from the
 * client always comes back empty.
 */
async function withContacts(strapi, clients) {
  const ids = clients.filter(Boolean).map((c) => c.id);
  if (!ids.length) return clients;
  const people = await strapi.entityService.findMany(CONTACT, {
    filters: { clientAccount: { id: { $in: ids } } }, fields: ['firstName', 'lastName', 'isPrimaryContact'], populate: { clientAccount: { fields: ['id'] } }, sort: 'id:asc', limit: 5000,
  });
  return clients.map((c) => c && { ...c, contacts: people.filter((p) => p.clientAccount?.id === c.id) });
}

/** One shape for both. A linked client is the source for the details the two share. */
function serialize(row, client) {
  const base = row || {};
  return {
    id: row ? String(row.id) : `client-${client.id}`,
    customerId: row?.id ?? null,
    clientId: client?.id ?? null,
    isClient: Boolean(client),
    name: text(base.name) || (client ? contactName(client) || text(client.companyName) : ''),
    company: client ? text(client.companyName) : text(base.company),
    email: client ? text(client.email) || text(base.email) : text(base.email),
    phone: client ? text(client.phone) || text(base.phone) : text(base.phone),
    gstin: client ? text(client.gstin) || text(base.gstin) : text(base.gstin),
    pan: text(base.pan),
    billingAddress: text(base.billingAddress) || (client ? clientAddress(client) : ''),
    shippingAddress: text(base.shippingAddress),
    city: text(base.city) || text(client?.city),
    state: text(base.state) || text(client?.state),
    country: text(base.country) || text(client?.country) || 'India',
    currency: text(base.currency) || 'INR',
    paymentTermsDays: base.paymentTermsDays ?? 15,
    notes: text(base.notes),
    status: base.status || 'ACTIVE',
    createdAt: base.createdAt || client?.createdAt || null,
  };
}

async function listCustomers(strapi, orgId, { q = '', status } = {}) {
  const apps = await billingApps(strapi, orgId);
  const [rows, clients] = await Promise.all([
    strapi.entityService.findMany(CUSTOMER, { filters: { organization: orgId }, populate: ['clientAccount'], sort: 'createdAt:desc', limit: MAX }),
    apps.grow ? strapi.entityService.findMany(CLIENT, { filters: { organization: orgId }, sort: 'createdAt:desc', limit: MAX }) : [],
  ]);
  const known = new Map((await withContacts(strapi, [...clients, ...(apps.grow ? rows.map((r) => r.clientAccount) : [])].filter(Boolean))).map((c) => [c.id, c]));
  const linked = new Set(rows.map((r) => r.clientAccount?.id).filter(Boolean));
  const all = [...rows.map((r) => serialize(r, known.get(r.clientAccount?.id) || null)), ...clients.filter((c) => !linked.has(c.id)).map((c) => serialize(null, known.get(c.id)))];
  const needle = text(q).toLowerCase();
  return {
    apps,
    data: all
      .filter((c) => (!status || c.status === status) && (!needle || [c.name, c.company, c.email, c.phone, c.gstin].join(' ').toLowerCase().includes(needle)))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))),
  };
}

/** Loads by either kind of id, only inside the organization. */
async function loadCustomer(strapi, orgId, id) {
  const m = /^(client-)?(\d+)$/.exec(String(id));
  if (!m) return null;
  const pk = Number(m[2]);
  const { grow } = await billingApps(strapi, orgId);
  if (m[1]) {
    if (!grow) return null;
    const client = await strapi.entityService.findOne(CLIENT, pk, { populate: ['organization'] });
    if (!client || orgIdFromRelation(client.organization) !== orgId) return null;
    const [row] = await strapi.entityService.findMany(CUSTOMER, { filters: { organization: orgId, clientAccount: pk }, limit: 1 });
    return { row: row || null, client: (await withContacts(strapi, [client]))[0], grow };
  }
  const row = await strapi.entityService.findOne(CUSTOMER, pk, { populate: ['organization', 'clientAccount'] });
  if (!row || orgIdFromRelation(row.organization) !== orgId) return null;
  return { row, client: grow && row.clientAccount ? (await withContacts(strapi, [row.clientAccount]))[0] : null, grow };
}

const FIELDS = ['name', 'company', 'email', 'phone', 'gstin', 'pan', 'billingAddress', 'shippingAddress', 'city', 'state', 'country', 'currency', 'notes', 'status'];

function cleanBody(body) {
  const data = {};
  for (const k of FIELDS) if (body[k] !== undefined) data[k] = text(body[k]) || null;
  if (body.paymentTermsDays !== undefined) data.paymentTermsDays = Math.max(0, Math.round(Number(body.paymentTermsDays) || 0));
  if (data.status && !['ACTIVE', 'ARCHIVED'].includes(data.status)) delete data.status;
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return { error: 'That email address does not look right' };
  return { data };
}

/** What a customer's details are called on a client. Empty values never wipe the client. */
function toClient(data, client) {
  const out = {};
  const company = data.company || (client ? null : data.name);
  if (company) out.companyName = company;
  for (const k of ['email', 'phone', 'gstin', 'city', 'state', 'country']) if (data[k]) out[k] = data[k];
  if (data.billingAddress && !text(client?.address)) out.address = data.billingAddress.replace(/\s*\n\s*/g, ', ').slice(0, 250);
  return out;
}

/** Creates or updates. `addAsClient` also makes the customer a client in Grow. Returns { data } or { error }. */
async function saveCustomer(strapi, orgId, actorId, found, body) {
  const { data, error } = cleanBody(body);
  if (error) return { error };
  const grow = found ? found.grow : (await billingApps(strapi, orgId)).grow;
  let client = found?.client || null;
  const name = data.name || found?.row?.name || data.company || (client ? contactName(client) || client.companyName : '');
  if (!name) return { error: 'Add a name or a company' };
  data.name = name;

  if (client) {
    const patch = toClient(data, client);
    if (Object.keys(patch).length) await strapi.entityService.update(CLIENT, client.id, { data: patch });
  } else if (body.addAsClient && grow) {
    const details = toClient({ ...found?.row, ...data });
    client = await strapi.entityService.create(CLIENT, { data: { ...details, companyName: details.companyName || name, status: 'ACTIVE', organization: orgId, assignedTo: actorId } });
  }
  if (client) data.clientAccount = client.id;
  const row = found?.row
    ? await strapi.entityService.update(CUSTOMER, found.row.id, { data })
    : await strapi.entityService.create(CUSTOMER, { data: { ...data, organization: orgId } });
  const fresh = await loadCustomer(strapi, orgId, row.id);
  return { data: serialize(fresh.row, fresh.client) };
}

/**
 * Points an invoice at its customer and, when they are also a client, at the client, so it shows on both.
 * Accepts either kind of id in `customer`; ids from another organization are refused.
 */
async function linkParty(strapi, orgId, data) {
  if (data.customer === undefined || (data.customer && typeof data.customer === 'object')) return null;
  if (!data.customer) { data.customer = null; return null; }
  const found = await loadCustomer(strapi, orgId, data.customer);
  if (!found) return 'That customer no longer exists';
  data.customer = found.row?.id ?? null;
  data.clientAccount = found.client?.id ?? null;
  return null;
}

module.exports = { billingApps, listCustomers, loadCustomer, saveCustomer, serialize, linkParty };
