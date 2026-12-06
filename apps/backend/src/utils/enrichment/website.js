'use strict';

/**
 * Website enrichment (G25): fetches the company's own public website (SSRF-guarded, capped) and
 * reads the title, description, social links and visible text. No crawling beyond the one page.
 */

const { safeGet } = require('./safe-fetch');

const decode = (s) =>
  String(s || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();

function normalizeWebsite(v) {
  let s = String(v || '').trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (!['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Registrable-ish host for dedupe: lowercase, no www. */
function domainOf(v) {
  const n = normalizeWebsite(v);
  return n ? new URL(n).hostname.replace(/^www\./, '').toLowerCase() : null;
}

const meta = (html, name) => {
  const re = new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*>`, 'i');
  const tag = (html.match(re) || [])[0];
  return tag ? decode((tag.match(/content=["']([^"']*)["']/i) || [])[1]) : null;
};

/** Pure: HTML → { title, description, linkedin, twitter, emails, phones, text }. */
function parseHtml(html) {
  const src = String(html || '');
  const title = decode((src.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]) || meta(src, 'og:title');
  const description = meta(src, 'description') || meta(src, 'og:description');
  const links = [...src.matchAll(/href=["']([^"']+)["']/gi)].map((m) => m[1]);
  const linkedin = links.find((l) => /^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/company\//i.test(l)) || null;
  const twitter = links.find((l) => /^https?:\/\/(www\.)?(twitter|x)\.com\/[A-Za-z0-9_]+\/?$/i.test(l)) || null;
  const emails = [...new Set([...src.matchAll(/mailto:([^"'?\s>]+)/gi)].map((m) => m[1].toLowerCase()))].slice(0, 5);
  const phones = [...new Set([...src.matchAll(/tel:([+\d][\d\s-]{6,})/gi)].map((m) => m[1].replace(/\s+/g, '')))].slice(0, 5);
  const text = decode(src.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).slice(0, 4000);
  return { title: title ? title.slice(0, 200) : null, description: description ? description.slice(0, 500) : null, linkedin, twitter, emails, phones, text };
}

/** Fetches + parses. deps = { fetch, lookup }. Throws URL_BLOCKED for unsafe targets. */
async function fetchWebsite(rawUrl, deps = {}) {
  const url = normalizeWebsite(rawUrl);
  if (!url) {
    const err = new Error('That does not look like a website address.');
    err.code = 'BAD_WEBSITE';
    throw err;
  }
  const res = await safeGet(url, deps);
  if (res.status !== 200 || !/html|text/i.test(res.contentType || 'text/html')) return { url: res.url, ok: false, status: res.status };
  return { url: res.url, ok: true, status: res.status, ...parseHtml(res.text) };
}

module.exports = { normalizeWebsite, domainOf, parseHtml, fetchWebsite };
