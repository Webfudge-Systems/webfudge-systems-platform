'use strict';

/**
 * Merge fields for email templates: {{lead.companyName}}, {{contact.firstName|there}}.
 * Only whitelisted fields resolve, so a template can never read tokens or private columns.
 * "|fallback" is used when the value is empty. Anything else is reported as `unresolved`.
 */

const FIELDS = {
  lead: ['companyName', 'email', 'phone', 'website', 'industry', 'city', 'state', 'country'],
  contact: ['firstName', 'lastName', 'fullName', 'email', 'phone', 'jobTitle'],
  user: ['firstName', 'lastName', 'fullName', 'email'],
  org: ['name'],
};

/** Every merge field a template may use, for the editor's insert menu. */
const MERGE_FIELDS = Object.entries(FIELDS).flatMap(([group, names]) => names.map((n) => `${group}.${n}`));

const TOKEN_RE = /\{\{\s*([a-z]+\.[A-Za-z]+)\s*(?:\|([^}]*))?\}\}/g;

const escapeHtml = (v) =>
  String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function valueOf(ctx, key) {
  const [group, name] = key.split('.');
  if (!FIELDS[group] || !FIELDS[group].includes(name)) return undefined;
  const src = ctx?.[group] || {};
  if (name === 'fullName' && src.fullName == null) {
    return [src.firstName, src.lastName].filter(Boolean).join(' ').trim() || '';
  }
  const v = src[name];
  return v == null ? '' : String(v).trim();
}

/**
 * @returns {{ text: string, unresolved: string[] }} unresolved = fields that were empty (no fallback) or unknown
 */
function renderMerge(template, ctx, { html = false } = {}) {
  const unresolved = new Set();
  const text = String(template ?? '').replace(TOKEN_RE, (_m, key, fallback) => {
    const v = valueOf(ctx, key);
    if (v === undefined) {
      unresolved.add(key);
      return '';
    }
    const out = v || (fallback != null ? fallback.trim() : '');
    if (!out) unresolved.add(key);
    return html ? escapeHtml(out) : out;
  });
  return { text, unresolved: [...unresolved] };
}

/** Plain-text body → safe HTML (escape, auto-link URLs, keep line breaks). */
function textToHtml(text) {
  const esc = escapeHtml(text);
  const linked = esc.replace(/\bhttps?:\/\/[^\s<]+/g, (u) => `<a href="${u}">${u}</a>`);
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5">${linked.replace(/\r?\n/g, '<br>')}</div>`;
}

module.exports = { FIELDS, MERGE_FIELDS, renderMerge, textToHtml, escapeHtml };
