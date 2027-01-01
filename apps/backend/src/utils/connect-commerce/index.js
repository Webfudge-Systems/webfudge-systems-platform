'use strict';

/**
 * Connect commerce (C16): catalog, carts / orders and UPI payment requests inside a WhatsApp chat.
 * Provider differences (Gupshup message shapes) live in connect-whatsapp/gupshup.js; payment-provider
 * differences live in ./payments.js. Amounts are integer paise. Every query carries the organization id.
 *
 * Flow: catalog (linked to Grow products) -> product / product-list message -> customer orders (inbound `order`)
 *   or an agent builds a cart -> cart summary -> payment request (link + UPI intent) -> provider webhook ->
 *   order paid, "payment received" message, Grow deal / invoice updated.
 */
const payments = require('./payments');

const UID = {
  item: 'api::connect-commerce.catalog-item', order: 'api::connect-commerce.order', pay: 'api::connect-commerce.payment-request', settings: 'api::connect-commerce.commerce-setting',
  product: 'api::crm-product.crm-product', invoice: 'api::invoice.invoice', activity: 'api::crm-activity.crm-activity', deal: 'api::deal.deal',
};
const q = (uid) => strapi.db.query(uid);
const fail = (status, message, code, extra = {}) => Object.assign(new Error(message), { status, code, ...extra });
const idOf = (v) => (v && typeof v === 'object' ? v.id : v);
const inr = (paise) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const MAX_LINES = 30;
const PAYABLE = ['cart', 'placed', 'payment_pending', 'failed'];

const tails = new Map();
async function withLock(key, fn) {
  const prev = tails.get(key) || Promise.resolve();
  let release;
  const next = new Promise((r) => (release = r));
  const tail = prev.then(() => next);
  tails.set(key, tail);
  await prev;
  try { return await fn(); } finally { release(); if (tails.get(key) === tail) tails.delete(key); }
}

// ---- settings ----------------------------------------------------------------------------------
const DEFAULT_SETTINGS = { catalogId: null, autoRequestPayment: true, paymentExpiryMinutes: 1440, paymentProvider: null };
async function getSettings(orgId) {
  const row = await q(UID.settings).findOne({ where: { organization: orgId } });
  return { ...DEFAULT_SETTINGS, ...(row || {}), id: row?.id ?? null };
}
async function saveSettings(orgId, b = {}) {
  const data = {};
  if (b.catalogId !== undefined) data.catalogId = b.catalogId ? String(b.catalogId).trim().slice(0, 64) : null;
  if (b.autoRequestPayment !== undefined) data.autoRequestPayment = Boolean(b.autoRequestPayment);
  if (b.paymentExpiryMinutes !== undefined) {
    const n = Number(b.paymentExpiryMinutes);
    if (!Number.isInteger(n) || n < 15 || n > 60 * 24 * 7) throw fail(400, 'Payment links can last 15 minutes to 7 days', 'BAD_EXPIRY');
    data.paymentExpiryMinutes = n;
  }
  if (b.paymentProvider !== undefined) {
    if (b.paymentProvider && !payments.PROVIDERS[b.paymentProvider]) throw fail(400, 'Unknown payment provider', 'UNKNOWN_PROVIDER');
    data.paymentProvider = b.paymentProvider || null;
  }
  const row = await q(UID.settings).findOne({ where: { organization: orgId } });
  if (row) await q(UID.settings).update({ where: { id: row.id }, data });
  else await q(UID.settings).create({ data: { ...data, organization: orgId } });
  return getSettings(orgId);
}

// ---- catalog -----------------------------------------------------------------------------------
const serializeItem = (r) => ({
  id: r.id, retailerId: r.retailerId, name: r.name, description: r.description || null, sku: r.sku || null, pricePaise: r.pricePaise, gstRate: Number(r.gstRate ?? 18),
  currency: r.currency || 'INR', imageUrl: r.imageUrl || null, active: r.active !== false, source: r.source, growProductId: r.growProductId || null,
  syncState: r.syncState, syncError: r.syncError || null, lastSyncedAt: r.lastSyncedAt || null,
});
const toPaise = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw fail(400, 'Price must be zero or more', 'BAD_PRICE');
  return Math.round(n * 100);
};
const retailerFor = (p) => String(p.sku || `grow-${p.id}`).trim().slice(0, 60);

async function listItems(orgId, { activeOnly = false } = {}) {
  const rows = await q(UID.item).findMany({ where: { organization: orgId, ...(activeOnly ? { active: true } : {}) }, orderBy: { name: 'asc' }, limit: 500 });
  return rows.map(serializeItem);
}

async function saveItem(orgId, id, b = {}) {
  const data = {};
  if (b.name !== undefined) {
    if (!String(b.name).trim()) throw fail(400, 'Name is required', 'BAD_NAME');
    data.name = String(b.name).trim().slice(0, 200);
  }
  if (b.description !== undefined) data.description = b.description ? String(b.description).slice(0, 5000) : null;
  if (b.price !== undefined) data.pricePaise = toPaise(b.price);
  if (b.gstRate !== undefined) data.gstRate = Math.min(100, Math.max(0, Number(b.gstRate) || 0));
  if (b.imageUrl !== undefined) {
    if (b.imageUrl && !/^https:\/\//i.test(b.imageUrl)) throw fail(400, 'Image must be a public https URL', 'BAD_IMAGE');
    data.imageUrl = b.imageUrl || null;
  }
  if (b.active !== undefined) data.active = Boolean(b.active);
  if (b.sku !== undefined) data.sku = b.sku ? String(b.sku).slice(0, 60) : null;
  if (id) {
    const row = await q(UID.item).findOne({ where: { id, organization: orgId } });
    if (!row) throw fail(404, 'Catalog item not found', 'NOT_FOUND');
    await q(UID.item).update({ where: { id }, data: { ...data, ...(row.syncState === 'synced' ? { syncState: 'pending' } : {}) } });
    return serializeItem(await q(UID.item).findOne({ where: { id } }));
  }
  if (!data.name) throw fail(400, 'Name is required', 'BAD_NAME');
  const retailerId = String(b.retailerId || data.sku || `item-${Date.now().toString(36)}`).trim().slice(0, 60);
  if (await q(UID.item).findOne({ where: { organization: orgId, retailerId } })) throw fail(409, 'An item with this product code already exists', 'DUPLICATE');
  const row = await q(UID.item).create({ data: { pricePaise: 0, ...data, retailerId, source: 'manual', syncState: 'local', organization: orgId } });
  return serializeItem(row);
}

async function removeItem(orgId, id) {
  const row = await q(UID.item).findOne({ where: { id, organization: orgId } });
  if (!row) throw fail(404, 'Catalog item not found', 'NOT_FOUND');
  await q(UID.item).delete({ where: { id } });
  return { id };
}

/** Links Grow products (G13) into the catalog. Idempotent by growProductId. */
async function syncFromGrow(orgId) {
  const products = await q(UID.product).findMany({ where: { organization: orgId }, limit: 1000 });
  const existing = await q(UID.item).findMany({ where: { organization: orgId, source: 'grow' }, limit: 2000 });
  const byProduct = new Map(existing.map((r) => [r.growProductId, r]));
  const taken = new Set((await q(UID.item).findMany({ where: { organization: orgId }, select: ['retailerId'], limit: 5000 })).map((r) => r.retailerId));
  let created = 0;
  let updated = 0;
  for (const p of products) {
    const data = { name: p.name, description: p.description || null, sku: p.sku || null, pricePaise: toPaise(p.unitPrice || 0), gstRate: Number(p.gstRate ?? 18), active: p.active !== false };
    const row = byProduct.get(p.id);
    if (row) {
      const changed = Object.keys(data).some((k) => String(row[k] ?? '') !== String(data[k] ?? ''));
      if (changed) { await q(UID.item).update({ where: { id: row.id }, data: { ...data, ...(row.syncState === 'synced' ? { syncState: 'pending' } : {}) } }); updated += 1; }
      continue;
    }
    let retailerId = retailerFor(p);
    if (taken.has(retailerId)) retailerId = `grow-${p.id}`;
    taken.add(retailerId);
    await q(UID.item).create({ data: { ...data, retailerId, source: 'grow', growProductId: p.id, syncState: 'local', organization: orgId } });
    created += 1;
  }
  return { created, updated, total: products.length };
}

/**
 * Pushes items to the provider's Meta Commerce catalog. MOCK ONLY: the Gupshup/Meta catalog-write API is not wired;
 * with a catalog id configured the items are marked `synced` locally. Product messages need the items to exist in the
 * Meta catalog linked to the WhatsApp number (done in Meta Commerce Manager) until a real sync is built.
 */
async function pushCatalog(orgId) {
  const s = await getSettings(orgId);
  if (!s.catalogId) throw fail(422, 'Add your Meta catalog id in Catalog settings first.', 'NO_CATALOG_ID');
  const rows = await q(UID.item).findMany({ where: { organization: orgId, active: true, syncState: { $in: ['local', 'pending', 'error'] } }, limit: 1000 });
  const now = new Date();
  for (const r of rows) await q(UID.item).update({ where: { id: r.id }, data: { syncState: 'synced', providerProductId: r.retailerId, syncError: null, lastSyncedAt: now } });
  return { synced: rows.length, mode: 'mock' };
}

// ---- pricing -----------------------------------------------------------------------------------
function priceLines(lines) {
  let subtotal = 0;
  let tax = 0;
  const items = lines.map((l) => {
    const lineTotal = l.unitPaise * l.quantity;
    const lineTax = Math.round((lineTotal * (l.gstRate || 0)) / 100);
    subtotal += lineTotal;
    tax += lineTax;
    return { retailerId: l.retailerId, catalogItemId: l.catalogItemId ?? null, name: l.name, quantity: l.quantity, unitPaise: l.unitPaise, gstRate: l.gstRate || 0, lineTotalPaise: lineTotal, ...(l.unmatched ? { unmatched: true } : {}) };
  });
  return { items, subtotalPaise: subtotal, taxPaise: tax, totalPaise: subtotal + tax };
}

async function linesFromRequest(orgId, input = []) {
  if (!Array.isArray(input) || !input.length) throw fail(400, 'Add at least one product', 'EMPTY_CART');
  if (input.length > MAX_LINES) throw fail(400, `A cart can hold ${MAX_LINES} products`, 'TOO_MANY_LINES');
  const out = [];
  for (const row of input) {
    const qty = Number(row.quantity ?? 1);
    if (!Number.isInteger(qty) || qty < 1 || qty > 999) throw fail(400, 'Quantity must be a whole number from 1 to 999', 'BAD_QUANTITY');
    const item = row.catalogItemId
      ? await q(UID.item).findOne({ where: { id: Number(row.catalogItemId), organization: orgId } })
      : await q(UID.item).findOne({ where: { retailerId: String(row.retailerId || ''), organization: orgId } });
    if (!item || item.active === false) throw fail(404, 'A product in this cart is not in your catalog', 'ITEM_NOT_FOUND');
    out.push({ retailerId: item.retailerId, catalogItemId: item.id, name: item.name, quantity: qty, unitPaise: item.pricePaise, gstRate: Number(item.gstRate ?? 18) });
  }
  return out;
}

// ---- orders ------------------------------------------------------------------------------------
const serializePayment = (p) => ({
  id: p.id, provider: p.provider, status: p.status, amountPaise: p.amountPaise, paymentUrl: p.paymentUrl || null, upiIntent: p.upiIntent || null,
  expiresAt: p.expiresAt || null, paidAt: p.paidAt || null, errorMessage: p.errorMessage || null,
});
const serializeOrder = (o, pay) => ({
  id: o.id, status: o.status, source: o.source, items: o.items || [], subtotalPaise: o.subtotalPaise, taxPaise: o.taxPaise, totalPaise: o.totalPaise, currency: o.currency || 'INR',
  note: o.note || null, conversationId: idOf(o.conversation) ?? null, dealId: o.dealId || null, invoiceId: o.invoiceId || null, paidAt: o.paidAt || null, createdAt: o.createdAt,
  payment: pay ? serializePayment(pay) : null,
});

async function loadConversation(orgId, conversationId) {
  const conv = await require('../connect-inbox').loadConversation(orgId, Number(conversationId));
  if (!conv) throw fail(404, 'Conversation not found', 'NOT_FOUND');
  return conv;
}
async function ownOrder(orgId, id) {
  const o = await q(UID.order).findOne({ where: { id: Number(id), organization: orgId }, populate: { conversation: true } });
  if (!o) throw fail(404, 'Order not found', 'NOT_FOUND');
  return o;
}
async function latestPayment(orgId, orderId) {
  const rows = await q(UID.pay).findMany({ where: { organization: orgId, order: orderId }, orderBy: { id: 'desc' }, limit: 1 });
  return rows[0] || null;
}
async function dealIdFor(orgId, conv) {
  const id = conv?.metadata?.crm?.dealId;
  return id && (await q(UID.deal).findOne({ where: { id, organization: orgId }, select: ['id'] })) ? id : null;
}

async function createCart({ orgId, conversationId, userId, items, note, invoiceId }) {
  const conv = await loadConversation(orgId, conversationId);
  const priced = priceLines(await linesFromRequest(orgId, items));
  let invId = null;
  if (invoiceId) {
    if (!(await q(UID.invoice).findOne({ where: { id: Number(invoiceId), organization: orgId }, select: ['id'] }))) throw fail(404, 'Invoice not found', 'NOT_FOUND');
    invId = Number(invoiceId);
  }
  const o = await q(UID.order).create({
    data: { organization: orgId, conversation: conv.id, contact: idOf(conv.contact), status: 'cart', source: 'agent', ...priced, currency: 'INR', note: note ? String(note).slice(0, 500) : null, createdByUser: userId, dealId: await dealIdFor(orgId, conv), invoiceId: invId },
  });
  return serializeOrder(o);
}

async function updateCart({ orgId, orderId, items, note }) {
  const o = await ownOrder(orgId, orderId);
  if (!['cart', 'placed', 'failed'].includes(o.status)) throw fail(409, 'This order can no longer be edited', 'ORDER_LOCKED');
  const data = {};
  if (items) Object.assign(data, priceLines(await linesFromRequest(orgId, items)));
  if (note !== undefined) data.note = note ? String(note).slice(0, 500) : null;
  await q(UID.order).update({ where: { id: o.id }, data });
  return serializeOrder(await ownOrder(orgId, o.id), await latestPayment(orgId, o.id));
}

async function cancelOrder({ orgId, orderId }) {
  const o = await ownOrder(orgId, orderId);
  if (o.status === 'paid') throw fail(409, 'A paid order cannot be cancelled here', 'ORDER_PAID');
  const pay = await latestPayment(orgId, o.id);
  if (pay && ['created', 'sent'].includes(pay.status)) await q(UID.pay).update({ where: { id: pay.id }, data: { status: 'cancelled' } });
  await q(UID.order).update({ where: { id: o.id }, data: { status: 'cancelled' } });
  return serializeOrder(await ownOrder(orgId, o.id), await latestPayment(orgId, o.id));
}

async function listOrders(orgId, { conversationId, status, limit = 100 } = {}) {
  const rows = await q(UID.order).findMany({
    where: { organization: orgId, ...(conversationId ? { conversation: Number(conversationId) } : {}), ...(status ? { status } : {}) },
    orderBy: { id: 'desc' }, limit: Math.min(Number(limit) || 100, 200), populate: { conversation: true },
  });
  const out = [];
  for (const o of rows) out.push(serializeOrder(o, await latestPayment(orgId, o.id)));
  return out;
}
async function getOrder(orgId, id) {
  const o = await ownOrder(orgId, id);
  return serializeOrder(o, await latestPayment(orgId, o.id));
}

// ---- outbound messages ---------------------------------------------------------------------------
async function send({ orgId, conversation, userId, message }) {
  const I = require('../connect-inbox');
  const msg = await I.queueOutboundMessage({ orgId, conversation, userId: userId ?? null, message });
  return I.serializeMessage({ ...msg, conversation: { id: conversation.id } });
}

const productText = (items) => items.map((i) => `• ${i.name} — ${inr(i.pricePaise)}${i.description ? `\n  ${String(i.description).slice(0, 120)}` : ''}`).join('\n');

/** One product -> `product` message, several -> `product_list`. Without a Meta catalog id the text fallback still goes out. */
async function sendProducts({ orgId, conversationId, userId, retailerIds, body }) {
  const ids = [...new Set((retailerIds || []).map(String))];
  if (!ids.length) throw fail(400, 'Choose at least one product', 'EMPTY_SELECTION');
  if (ids.length > 30) throw fail(400, 'WhatsApp shows at most 30 products in one message', 'TOO_MANY_LINES');
  const conv = await loadConversation(orgId, conversationId);
  const rows = await q(UID.item).findMany({ where: { organization: orgId, retailerId: { $in: ids }, active: true }, limit: 40 });
  const byId = new Map(rows.map((r) => [r.retailerId, r]));
  const items = ids.map((id) => byId.get(id)).filter(Boolean);
  if (items.length !== ids.length) throw fail(404, 'A chosen product is not in your catalog', 'ITEM_NOT_FOUND');
  const s = await getSettings(orgId);
  const slim = items.map((i) => ({ retailerId: i.retailerId, name: i.name, pricePaise: i.pricePaise, imageUrl: i.imageUrl || null }));
  const text = String(body || '').trim() || (items.length === 1 ? 'Here is the product you asked about:' : 'Here are some products you may like:');
  const interactive = items.length === 1
    ? { kind: 'product', catalogId: s.catalogId, retailerId: slim[0].retailerId, items: slim }
    : { kind: 'product_list', catalogId: s.catalogId, header: 'Our products', sections: [{ title: 'Products', retailerIds: slim.map((i) => i.retailerId) }], items: slim };
  return send({ orgId, conversation: conv, userId, message: { type: 'interactive', body: `${text}\n${productText(items)}`, interactive } });
}

function cartText(o) {
  const lines = (o.items || []).map((i) => `• ${i.name} × ${i.quantity} — ${inr(i.lineTotalPaise)}`);
  return [`Your order #${o.id}`, ...lines, `Subtotal: ${inr(o.subtotalPaise)}`, `GST: ${inr(o.taxPaise)}`, `Total: ${inr(o.totalPaise)}`].join('\n');
}

async function sendCartSummary({ orgId, orderId, userId, sender }) {
  const o = await ownOrder(orgId, orderId);
  if (!o.items?.length) throw fail(409, 'This order has no products', 'EMPTY_CART');
  const conv = await loadConversation(orgId, idOf(o.conversation));
  const message = await send({ orgId, conversation: conv, userId, message: { type: 'text', body: cartText(o), ...(sender ? { sender } : {}) } });
  return { order: await getOrder(orgId, o.id), message };
}

/** Creates the provider payment link (UPI) and posts it into the chat. One live request per order: a second call re-sends it. */
async function requestPayment({ orgId, orderId, userId, sender }) {
  return withLock(`pay:${orgId}:${orderId}`, async () => {
    const o = await ownOrder(orgId, orderId);
    if (o.status === 'paid') throw fail(409, 'This order is already paid', 'ORDER_PAID');
    if (!PAYABLE.includes(o.status)) throw fail(409, 'This order cannot be paid', 'ORDER_LOCKED');
    if (!o.items?.length || o.totalPaise < 100) throw fail(409, 'Add products worth at least ₹1 first', 'EMPTY_CART');
    const conv = await loadConversation(orgId, idOf(o.conversation));
    const live = await latestPayment(orgId, o.id);
    const s = await getSettings(orgId);
    let pay = live && ['created', 'sent'].includes(live.status) && live.amountPaise === o.totalPaise && (!live.expiresAt || new Date(live.expiresAt) > new Date()) ? live : null;
    if (!pay) {
      const expiresAt = new Date(Date.now() + s.paymentExpiryMinutes * 60e3);
      const phone = conv.contact?.phone || conv.externalContactId || '';
      let link;
      try {
        link = await payments.createPaymentLink(s.paymentProvider, {
          amountPaise: o.totalPaise, currency: 'INR', reference: `wfo_${o.id}`, description: `Order #${o.id}`, expiresAt,
          customer: { name: [conv.contact?.firstName, conv.contact?.lastName].filter(Boolean).join(' ') || undefined, phone: phone ? `+${String(phone).replace(/\D/g, '')}` : undefined },
          notes: { orderId: String(o.id), organizationId: String(orgId), kind: 'whatsapp_order' },
        });
      } catch (e) {
        if (e.status) throw e;
        throw fail(502, 'We could not create the payment link. Try again in a minute.', 'PROVIDER_ERROR');
      }
      pay = await q(UID.pay).create({
        data: { organization: orgId, order: o.id, conversation: conv.id, provider: link.provider, providerRef: link.providerRef, amountPaise: o.totalPaise, currency: 'INR', status: 'created', paymentUrl: link.paymentUrl, upiIntent: link.upiIntent, expiresAt: link.expiresAt || expiresAt },
      });
    }
    const text = `Please pay ${inr(o.totalPaise)} for order #${o.id} with any UPI app:\n${pay.paymentUrl}`;
    const message = await send({
      orgId, conversation: conv, userId,
      message: { type: 'interactive', body: text, interactive: { kind: 'payment_request', orderId: o.id, paymentRequestId: pay.id, amountPaise: o.totalPaise, paymentUrl: pay.paymentUrl, upiIntent: pay.upiIntent || null, expiresAt: pay.expiresAt }, ...(sender ? { sender } : {}) },
    });
    await q(UID.pay).update({ where: { id: pay.id }, data: { status: 'sent' } });
    await q(UID.order).update({ where: { id: o.id }, data: { status: 'payment_pending' } });
    return { order: await getOrder(orgId, o.id), message };
  });
}

// ---- inbound order (customer used the WhatsApp cart) -----------------------------------------------
/** Meta / Gupshup order payload -> normalised lines. Accepts snake_case and camelCase. */
function parseOrderPayload(p = {}) {
  const raw = p.product_items || p.productItems || p.items || [];
  const items = (Array.isArray(raw) ? raw : []).map((i) => ({
    retailerId: String(i.product_retailer_id ?? i.productRetailerId ?? i.retailerId ?? i.id ?? ''),
    quantity: Math.max(1, Math.min(999, parseInt(i.quantity, 10) || 1)),
    priceMajor: Number(i.item_price ?? i.itemPrice ?? i.price),
  })).filter((i) => i.retailerId);
  return { catalogId: p.catalog_id || p.catalogId || null, note: p.text || p.note || null, orderId: p.order_id || p.orderId || null, items };
}

async function onInboundOrder({ org, conversation, message }) {
  const orgId = idOf(org);
  const parsed = parseOrderPayload(message?.interactive?.order);
  if (!parsed.items.length) return null;
  const dedupeKey = `inbound:${message.id}`;
  const dup = await q(UID.order).findOne({ where: { dedupeKey } });
  if (dup) return { duplicate: true, order: serializeOrder(dup) };
  const catalog = await q(UID.item).findMany({ where: { organization: orgId, retailerId: { $in: parsed.items.map((i) => i.retailerId) } }, limit: 100 });
  const by = new Map(catalog.map((r) => [r.retailerId, r]));
  const lines = parsed.items.slice(0, MAX_LINES).map((i) => {
    const c = by.get(i.retailerId);
    if (c) return { retailerId: c.retailerId, catalogItemId: c.id, name: c.name, quantity: i.quantity, unitPaise: c.pricePaise, gstRate: Number(c.gstRate ?? 18) };
    return { retailerId: i.retailerId, name: i.retailerId, quantity: i.quantity, unitPaise: Number.isFinite(i.priceMajor) ? Math.round(i.priceMajor * 100) : 0, gstRate: 18, unmatched: true };
  });
  const conv = await loadConversation(orgId, conversation.id);
  let o;
  try {
    o = await q(UID.order).create({
      data: { organization: orgId, conversation: conv.id, contact: idOf(conv.contact), status: 'placed', source: 'customer', ...priceLines(lines), currency: 'INR', note: parsed.note ? String(parsed.note).slice(0, 500) : null, providerOrderRef: parsed.orderId ? String(parsed.orderId) : null, dedupeKey, dealId: await dealIdFor(orgId, conv) },
    });
  } catch (e) {
    const again = await q(UID.order).findOne({ where: { dedupeKey } });
    if (again) return { duplicate: true, order: serializeOrder(again) };
    throw e;
  }
  const unmatched = lines.some((l) => l.unmatched);
  // Reply in the chat: summary, then (when enabled and every price is known) the payment request. Failures never break ingestion.
  try {
    await sendCartSummary({ orgId, orderId: o.id, userId: null, sender: 'system' });
    const s = await getSettings(orgId);
    if (s.autoRequestPayment && !unmatched && o.totalPaise >= 100) await requestPayment({ orgId, orderId: o.id, userId: null, sender: 'system' });
  } catch (e) {
    strapi.log.warn(`[connect-commerce] auto reply for order ${o.id} failed: ${e?.message || e}`);
  }
  await noteOnGrow(orgId, conv, o, `WhatsApp order #${o.id} received · ${inr(o.totalPaise)}`);
  return { duplicate: false, order: await getOrder(orgId, o.id) };
}

// ---- Grow record -----------------------------------------------------------------------------------
async function noteOnGrow(orgId, conv, order, summary) {
  try {
    const state = await require('../connect-crm-sync').linkState(orgId, conv);
    const meta = { connect: { orderId: order.id, conversationId: conv.id, totalPaise: order.totalPaise, href: `/?conversation=${conv.id}` } };
    if (state.deal) await strapi.entityService.create(UID.activity, { data: { organization: orgId, action: 'comment', subjectType: 'deal', subjectId: state.deal.id, summary: summary.slice(0, 255), meta, ...(state.lead ? { leadCompany: state.lead.id } : {}) } });
    else if (state.lead) await strapi.entityService.create(UID.activity, { data: { organization: orgId, action: 'comment', subjectType: 'lead_company', subjectId: state.lead.id, leadCompany: state.lead.id, summary: summary.slice(0, 255), meta } });
    return Boolean(state.deal || state.lead);
  } catch (e) {
    strapi.log.warn(`[connect-commerce] Grow note failed: ${e?.message || e}`);
    return false;
  }
}

async function applyPaidToInvoice(orgId, order) {
  if (!order.invoiceId) return false;
  const inv = await q(UID.invoice).findOne({ where: { id: order.invoiceId, organization: orgId } });
  if (!inv) return false;
  const total = Number(inv.total) || 0;
  const paid = Math.round(((Number(inv.amountPaid) || 0) + order.totalPaise / 100) * 100) / 100;
  const balance = Math.max(0, Math.round((total - paid) * 100) / 100);
  const today = new Date().toISOString().slice(0, 10);
  // A payment row, so it is listed on the invoice and counted when the next payment is recorded.
  const { keepEarlierPaid } = require('../invoice-service');
  await keepEarlierPaid(strapi, inv, orgId);
  await strapi.entityService.create('api::invoice-payment.invoice-payment', { data: { amount: order.totalPaise / 100, paidOn: today, method: 'OTHER', reference: `WhatsApp order #${order.id}`, invoice: inv.id, organization: orgId } });
  await q(UID.invoice).update({ where: { id: inv.id }, data: { amountPaid: paid, balanceDue: balance, status: balance === 0 ? 'PAID' : 'PARTIAL', paidOn: balance === 0 ? today : null } });
  return true;
}

// ---- payment webhook ---------------------------------------------------------------------------------
/** Applies one verified provider event. Idempotent: a paid request never changes again (provider retries, duplicates). */
async function applyPaymentEvent(ev) {
  const pay = await q(UID.pay).findOne({ where: { providerRef: ev.providerRef }, populate: { order: true, organization: true } });
  if (!pay) return { matched: false };
  const orgId = idOf(pay.organization);
  return withLock(`payev:${pay.id}`, async () => {
    const fresh = await q(UID.pay).findOne({ where: { id: pay.id } });
    if (fresh.status === 'paid') return { matched: true, applied: false, status: 'paid' };
    if (['failed', 'expired', 'cancelled'].includes(fresh.status) && ev.status !== 'paid') return { matched: true, applied: false, status: fresh.status };
    if (ev.status === 'paid' && ev.amountPaise && ev.amountPaise < fresh.amountPaise) {
      await q(UID.pay).update({ where: { id: pay.id }, data: { lastEvent: { status: ev.status, at: new Date(), note: 'underpaid' } } });
      return { matched: true, applied: false, status: fresh.status, underpaid: true };
    }
    const now = new Date();
    await q(UID.pay).update({ where: { id: pay.id }, data: { status: ev.status, providerPaymentId: ev.providerPaymentId || fresh.providerPaymentId, lastEvent: { status: ev.status, eventId: ev.eventId || null, at: now }, ...(ev.status === 'paid' ? { paidAt: now } : {}) } });
    const order = await q(UID.order).findOne({ where: { id: idOf(pay.order), organization: orgId }, populate: { conversation: true } });
    if (!order) return { matched: true, applied: true, status: ev.status };
    if (ev.status === 'paid') {
      await q(UID.order).update({ where: { id: order.id }, data: { status: 'paid', paidAt: now, growSyncedAt: now } });
      await applyPaidToInvoice(orgId, order).catch((e) => strapi.log.warn(`[connect-commerce] invoice update failed: ${e?.message || e}`));
      if (order.conversation) {
        const conv = await loadConversation(orgId, order.conversation.id).catch(() => null);
        if (conv) {
          await noteOnGrow(orgId, conv, order, `WhatsApp order #${order.id} paid · ${inr(order.totalPaise)}`);
          try { await send({ orgId, conversation: conv, userId: null, message: { type: 'text', body: `Payment of ${inr(order.totalPaise)} received for order #${order.id}. Thank you!`, sender: 'system' } }); } catch (e) { strapi.log.warn(`[connect-commerce] receipt message failed: ${e?.message || e}`); }
        }
      }
    } else if (order.status !== 'paid') {
      await q(UID.order).update({ where: { id: order.id }, data: { status: ev.status === 'failed' ? 'failed' : 'placed' } });
    }
    return { matched: true, applied: true, status: ev.status };
  });
}

/** @returns {Promise<{status:number, body:object}>} 404 when the provider or signature is wrong (nothing to enumerate); 200 for ignored events. */
async function handlePaymentWebhook({ providerName, rawBody, headers, body }) {
  const p = payments.PROVIDERS[providerName];
  const notFound = { status: 404, body: { error: { status: 404, name: 'NotFoundError', message: 'Not found' } } };
  if (!p || !p.verifyWebhook({ rawBody, headers })) return notFound;
  const ev = p.parseWebhook(body);
  if (ev.kind !== 'payment') return { status: 200, body: { ok: true, ignored: ev.reason } };
  const r = await applyPaymentEvent(ev);
  return { status: 200, body: { ok: true, matched: r.matched, applied: Boolean(r.applied) } };
}

/** Cron: payment requests past their expiry become `expired` (the provider normally tells us first). */
async function expireDue({ now = new Date() } = {}) {
  const rows = await q(UID.pay).findMany({ where: { status: { $in: ['created', 'sent'] }, expiresAt: { $lt: now } }, limit: 200 });
  for (const r of rows) await applyPaymentEvent({ providerRef: r.providerRef, status: 'expired' });
  return rows.length;
}

module.exports = {
  UID, getSettings, saveSettings, listItems, saveItem, removeItem, syncFromGrow, pushCatalog, serializeItem, priceLines,
  createCart, updateCart, cancelOrder, listOrders, getOrder, sendProducts, sendCartSummary, requestPayment,
  parseOrderPayload, onInboundOrder, applyPaymentEvent, handlePaymentWebhook, expireDue, cartText, payments,
};
