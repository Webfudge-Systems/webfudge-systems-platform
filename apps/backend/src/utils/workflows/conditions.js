'use strict';

/** Template + condition helpers. Paths read the event payload, e.g. "deal.stage", "lead.status". */

function getPath(obj, path) {
  return String(path || '').split('.').filter(Boolean).reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function renderTemplate(text, ctx) {
  return String(text ?? '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, p) => {
    const v = getPath(ctx, p);
    return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  });
}

const isEmpty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);
const num = (v) => (v === '' || v == null ? NaN : Number(v));

function evaluate(cond, ctx) {
  const left = getPath(ctx, cond.field);
  const right = cond.value;
  const s = (v) => String(v ?? '').toLowerCase();
  switch (cond.operator || 'equals') {
    case 'equals': return s(left) === s(right);
    case 'not_equals': return s(left) !== s(right);
    case 'contains': return s(left).includes(s(right));
    case 'not_contains': return !s(left).includes(s(right));
    case 'greater_than': return num(left) > num(right);
    case 'less_than': return num(left) < num(right);
    case 'is_empty': return isEmpty(left);
    case 'is_not_empty': return !isEmpty(left);
    default: return false;
  }
}

module.exports = { getPath, renderTemplate, evaluate };
