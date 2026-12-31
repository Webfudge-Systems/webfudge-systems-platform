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

/** Several rules joined with `match: 'all' | 'any'`; older workflows keep one rule directly on the config. */
const rulesOf = (cond) => (Array.isArray(cond?.rules) && cond.rules.length ? cond.rules : [cond || {}]);
function evaluate(cond, ctx) {
  const rules = rulesOf(cond);
  return cond?.match === 'any' ? rules.some((r) => holds(r, ctx)) : rules.every((r) => holds(r, ctx));
}

function holds(cond, ctx) {
  const left = getPath(ctx, cond.field);
  const right = cond.value;
  const s = (v) => String(v ?? '').toLowerCase();
  switch (cond.operator || 'equals') {
    case 'equals': return s(left) === s(right);
    case 'not_equals': return s(left) !== s(right);
    case 'contains': return s(left).includes(s(right));
    case 'not_contains': return !s(left).includes(s(right));
    case 'contains_any': return s(right).split(',').map((w) => w.trim()).filter(Boolean).some((w) => s(left).includes(w));
    case 'greater_than': return num(left) > num(right);
    case 'less_than': return num(left) < num(right);
    case 'is_empty': return isEmpty(left);
    case 'is_not_empty': return !isEmpty(left);
    default: return false;
  }
}

module.exports = { getPath, renderTemplate, evaluate, rulesOf };
