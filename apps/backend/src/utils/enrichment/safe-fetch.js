'use strict';

/**
 * Server-side fetch for enrichment (G25): every hop goes through the P6 SSRF guard
 * (utils/workflows/ssrf.js), redirects are followed by hand (max 3, each re-checked), the body is
 * capped and the request times out. Tests inject `fetch` and `lookup`; nothing here calls out on its own.
 */

const { assertSafeUrl } = require('../workflows/ssrf');

const MAX_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;

async function readCapped(res, max) {
  if (!res.body || typeof res.body.getReader !== 'function') return String(await res.text()).slice(0, max);
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    chunks.push(value);
    if (size >= max) {
      try { await reader.cancel(); } catch { /* ignore */ }
      break;
    }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8').slice(0, max);
}

/** GET a URL safely. Returns { status, url, text, contentType }. Throws URL_BLOCKED on an unsafe hop. */
async function safeGet(rawUrl, { fetch: doFetch = globalThis.fetch, lookup, headers = {}, timeoutMs = 8000, maxBytes = MAX_BYTES } = {}) {
  let url = String(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertSafeUrl(url, { lookup, ignoreAllowList: true });
    const res = await doFetch(url, {
      method: 'GET',
      redirect: 'manual',
      headers: { 'User-Agent': 'Webfudge-Enrichment/1', Accept: 'text/html,application/json;q=0.9,*/*;q=0.5', ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status >= 300 && res.status < 400 && res.headers?.get?.('location')) {
      url = new URL(res.headers.get('location'), url).toString();
      continue;
    }
    const contentType = String(res.headers?.get?.('content-type') || '');
    const text = res.status >= 200 && res.status < 300 ? await readCapped(res, maxBytes) : '';
    return { status: res.status, url, text, contentType };
  }
  const err = new Error('Too many redirects.');
  err.code = 'TOO_MANY_REDIRECTS';
  throw err;
}

module.exports = { safeGet };
