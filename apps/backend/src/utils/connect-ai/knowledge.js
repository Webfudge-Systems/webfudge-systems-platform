'use strict';

/**
 * Connect AI agent knowledge base (C14, SaaS only). Sources are rows of api::connect-ai.connect-ai-source;
 * their text is chunked + embedded by P5 business memory (sourceType 'connect_kb', sourceId = source id),
 * so there is one vector store. Every query carries the organization id.
 *
 * Kinds: faq (title = question, content = answer), text (pasted / .txt / .md), file (PDF, best-effort text),
 * url (one web page, SSRF-guarded, scripts stripped), products (the org's active Grow catalogue).
 */
const zlib = require('node:zlib');
const { assertSafeUrl } = require('../workflows/ssrf');
const { getMemory } = require('../ai/memory');

const UID = { source: 'api::connect-ai.connect-ai-source', product: 'api::crm-product.crm-product' };
const KB = 'connect_kb';
const MAX_TEXT = 200000; // characters stored per source
const MAX_FILE_BYTES = 700 * 1024; // keeps the base64 JSON body under Strapi's 1 MB default
const MAX_PAGE_BYTES = 1024 * 1024;
const MAX_SOURCES = 200;
const KINDS = ['faq', 'text', 'file', 'url', 'products'];

const q = (uid) => strapi.db.query(uid);
const fail = (status, message, code) => Object.assign(new Error(message), { status, code });
const clean = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim().slice(0, max);

// ---- text extraction -------------------------------------------------------------------------
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&nbsp;': ' ' };
function htmlToText(html) {
  return String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|template|head)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article)\s*>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (m) => ENTITIES[m] || ' ')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
const htmlTitle = (html) => htmlToText((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '').slice(0, 120);

/** Best-effort PDF text: inflates content streams and reads Tj / TJ strings. Scanned PDFs yield nothing. */
function pdfToText(buf) {
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw fail(422, 'That file is not a PDF.', 'BAD_FILE');
  const raw = buf.toString('latin1');
  const out = [];
  const unesc = (s) => s.replace(/\\([nrtbf()\\])/g, (_, c) => ({ n: '\n', r: '', t: ' ', b: '', f: '' }[c] ?? c)).replace(/\\(\d{1,3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m;
  while ((m = re.exec(raw))) {
    let data = Buffer.from(m[1], 'latin1');
    try {
      data = zlib.inflateSync(data);
    } catch {
      /* not compressed (or not Flate): try as is */
    }
    const text = data.toString('latin1');
    if (!/\bBT\b/.test(text)) continue;
    for (const t of text.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj|\[((?:\\.|[^\]])*)\]\s*TJ/g)) {
      if (t[1] !== undefined) out.push(unesc(t[1]));
      else for (const s of t[2].matchAll(/\(((?:\\.|[^\\)])*)\)/g)) out.push(unesc(s[1]));
      out.push(' ');
    }
    out.push('\n');
  }
  return out.join('').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

// ---- fetching a web page (SSRF guarded; every redirect hop is re-checked) ----------------------
async function fetchPage(rawUrl, { fetchImpl = fetch, lookup } = {}) {
  let url = rawUrl;
  for (let hop = 0; hop < 4; hop += 1) {
    const safe = await assertSafeUrl(url, lookup ? { lookup } : undefined).catch((e) => {
      throw fail(422, e.message.replace('Webhook', 'Website'), 'URL_BLOCKED');
    });
    const res = await fetchImpl(safe.url.toString(), { redirect: 'manual', headers: { 'User-Agent': 'WebfudgeConnectBot/1.0', Accept: 'text/html,text/plain' }, signal: AbortSignal.timeout(8000) });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const next = res.headers.get('location');
      if (!next) throw fail(422, 'The page redirected nowhere.', 'FETCH_FAILED');
      url = new URL(next, safe.url).toString();
      continue;
    }
    if (!res.ok) throw fail(422, `The page answered ${res.status}.`, 'FETCH_FAILED');
    const type = String(res.headers.get('content-type') || '');
    if (type && !/text\/(html|plain)|application\/xhtml/i.test(type)) throw fail(422, 'Only web pages and plain text can be read.', 'BAD_CONTENT_TYPE');
    const body = Buffer.from(await res.arrayBuffer());
    if (body.length > MAX_PAGE_BYTES) throw fail(413, 'That page is too large (1 MB max).', 'TOO_LARGE');
    const html = body.toString('utf8');
    return { title: htmlTitle(html), text: /html/i.test(type) || /<html|<body/i.test(html) ? htmlToText(html) : html.trim() };
  }
  throw fail(422, 'Too many redirects.', 'FETCH_FAILED');
}

// ---- products (Grow G13) ---------------------------------------------------------------------
async function productsText(orgId) {
  const rows = await q(UID.product).findMany({ where: { organization: orgId, active: true }, orderBy: { id: 'asc' }, limit: 500 });
  return rows
    .map((p) => `${p.name}${p.sku ? ` (SKU ${p.sku})` : ''}: ${p.kind || 'product'}, price INR ${Number(p.unitPrice || 0)} per ${p.unit || 'unit'}${p.gstRate ? `, GST ${Number(p.gstRate)}%` : ''}.${p.description ? ` ${String(p.description).trim()}` : ''}`)
    .join('\n\n');
}

// ---- indexing --------------------------------------------------------------------------------
const serialize = (s) => ({
  id: s.id, kind: s.kind, title: s.title, url: s.url || null, status: s.status, error: s.error || null,
  chunkCount: s.chunkCount || 0, charCount: s.charCount || 0, indexedAt: s.indexedAt || null,
  content: s.kind === 'faq' || s.kind === 'text' ? s.content || '' : undefined, createdAt: s.createdAt, updatedAt: s.updatedAt,
});

async function reindex(orgId, source, { fetchImpl, lookup } = {}) {
  const mem = getMemory(strapi);
  try {
    let text = source.content || '';
    let title = source.title;
    if (source.kind === 'url') {
      const page = await fetchPage(source.url, { fetchImpl, lookup });
      text = page.text;
      if (!title) title = page.title || source.url;
    } else if (source.kind === 'products') {
      text = await productsText(orgId);
    } else if (source.kind === 'faq') {
      text = `Q: ${source.title}\nA: ${source.content || ''}`;
    }
    text = clean(text, MAX_TEXT);
    if (!text) throw fail(422, 'No readable text was found in this source.', 'EMPTY');
    const { chunks } = await mem.index(orgId, { sourceType: KB, sourceId: source.id, text, metadata: { title: title || source.title, kind: source.kind, sourceId: source.id } });
    return q(UID.source).update({ where: { id: source.id }, data: { title: title || source.title, status: 'ready', error: null, chunkCount: chunks, charCount: text.length, indexedAt: new Date() } });
  } catch (err) {
    await mem.remove(orgId, KB, source.id).catch(() => {});
    await q(UID.source).update({ where: { id: source.id }, data: { status: 'failed', error: String(err.message || err).slice(0, 240), chunkCount: 0 } });
    if (err.status) throw err;
    throw fail(500, 'Could not index this source.', 'INDEX_FAILED');
  }
}

/** Create a source and index it. Returns the serialized row; indexing errors are thrown after the failed row is stored. */
async function createSource(orgId, input = {}, opts = {}) {
  const kind = String(input.kind || '');
  if (!KINDS.includes(kind)) throw fail(400, `kind must be one of ${KINDS.join(', ')}`);
  if ((await q(UID.source).count({ where: { organization: orgId } })) >= MAX_SOURCES) throw fail(422, `At most ${MAX_SOURCES} sources per organization.`, 'LIMIT');
  const data = { kind, organization: orgId, status: 'pending', title: clean(input.title, 200) };
  if (kind === 'faq') {
    data.content = clean(input.answer ?? input.content, 4000);
    if (!data.title || !data.content) throw fail(400, 'A FAQ needs a question and an answer.');
  } else if (kind === 'text') {
    data.content = clean(input.content, MAX_TEXT);
    if (!data.title || !data.content) throw fail(400, 'A text source needs a title and content.');
  } else if (kind === 'file') {
    const name = clean(input.fileName, 120) || 'document';
    let text;
    if (/\.pdf$/i.test(name) || input.mimeType === 'application/pdf') {
      const buf = Buffer.from(String(input.fileBase64 || ''), 'base64');
      if (!buf.length) throw fail(400, 'fileBase64 is required.');
      if (buf.length > MAX_FILE_BYTES) throw fail(413, 'That file is too large (700 KB max).', 'TOO_LARGE');
      text = pdfToText(buf);
    } else if (/\.(txt|md|markdown)$/i.test(name) || String(input.mimeType || '').startsWith('text/')) {
      text = String(input.content ?? Buffer.from(String(input.fileBase64 || ''), 'base64').toString('utf8'));
      if (Buffer.byteLength(text) > MAX_FILE_BYTES) throw fail(413, 'That file is too large (700 KB max).', 'TOO_LARGE');
    } else throw fail(415, 'Upload a .txt, .md or .pdf file.', 'BAD_FILE');
    data.title = data.title || name;
    data.content = clean(text, MAX_TEXT);
    if (!data.content) throw fail(422, 'No readable text was found in that file.', 'EMPTY');
  } else if (kind === 'url') {
    data.url = clean(input.url, 500);
    if (!data.url) throw fail(400, 'url is required.');
    await assertSafeUrl(data.url, opts.lookup ? { lookup: opts.lookup } : undefined).catch((e) => { throw fail(422, e.message.replace('Webhook', 'Website'), 'URL_BLOCKED'); }); // fail before storing
    data.title = data.title || data.url;
  } else if (kind === 'products') {
    data.title = data.title || 'Product catalogue';
    if (await q(UID.source).findOne({ where: { organization: orgId, kind: 'products' } })) throw fail(409, 'The product catalogue is already a source. Re-sync it instead.', 'EXISTS');
  }
  const row = await q(UID.source).create({ data });
  const done = await reindex(orgId, row, opts);
  return serialize(done);
}

async function own(orgId, id) {
  const row = Number(id) > 0 ? await q(UID.source).findOne({ where: { id: Number(id), organization: orgId } }) : null;
  if (!row) throw fail(404, 'Source not found');
  return row;
}

async function updateSource(orgId, id, input = {}, opts = {}) {
  const row = await own(orgId, id);
  const data = {};
  if (input.title !== undefined) data.title = clean(input.title, 200) || row.title;
  if (input.content !== undefined || input.answer !== undefined) {
    if (!['faq', 'text', 'file'].includes(row.kind)) throw fail(400, 'This source has no editable content.');
    data.content = clean(input.answer ?? input.content, row.kind === 'faq' ? 4000 : MAX_TEXT);
  }
  if (input.url !== undefined && row.kind === 'url') {
    data.url = clean(input.url, 500);
    await assertSafeUrl(data.url, opts.lookup ? { lookup: opts.lookup } : undefined).catch((e) => { throw fail(422, e.message.replace('Webhook', 'Website'), 'URL_BLOCKED'); });
  }
  const next = await q(UID.source).update({ where: { id: row.id }, data });
  return serialize(await reindex(orgId, next, opts));
}

/** Re-fetch / re-read a source (web page, product catalogue). */
async function resync(orgId, id, opts = {}) {
  return serialize(await reindex(orgId, await own(orgId, id), opts));
}

async function removeSource(orgId, id) {
  const row = await own(orgId, id);
  await getMemory(strapi).remove(orgId, KB, row.id);
  await q(UID.source).delete({ where: { id: row.id } });
  return { id: row.id, deleted: true };
}

async function listSources(orgId) {
  const rows = await q(UID.source).findMany({ where: { organization: orgId }, orderBy: { id: 'desc' }, limit: MAX_SOURCES });
  return rows.map(serialize);
}

/** Top chunks for a question, with the source title for citations. */
async function retrieve(orgId, query, { k = 5 } = {}) {
  const hits = await getMemory(strapi).search(orgId, query, { k, sourceTypes: [KB] });
  return hits.map((h) => ({ sourceId: Number(h.sourceId), title: h.metadata?.title || 'Knowledge base', kind: h.metadata?.kind || null, text: h.text, score: h.score }));
}

module.exports = { UID, KB, KINDS, MAX_FILE_BYTES, htmlToText, pdfToText, fetchPage, createSource, updateSource, resync, removeSource, listSources, retrieve, serialize };
