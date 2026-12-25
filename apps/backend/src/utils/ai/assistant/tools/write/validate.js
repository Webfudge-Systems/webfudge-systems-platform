'use strict';

/**
 * Strict input validation for assistant write tools. The model's arguments are untrusted text:
 * every field is allowlisted, typed and length-capped, unknown keys are rejected (not ignored),
 * strings are trimmed and stripped of control characters.
 *
 * Schema node: { type: 'string'|'number'|'integer'|'boolean'|'array'|'object', required?, maxLength?,
 *   minLength?, min?, max?, enum?, format?: 'email'|'date'|'currency', items?, maxItems?, minItems?,
 *   properties? (object), default? }
 */

const { AiError } = require('@webfudge/ai');

class WriteToolValidationError extends AiError {
  constructor(errors) {
    super(`Invalid input: ${errors.join('; ')}`, { code: 'AI_WRITE_INVALID_INPUT', status: 422, details: { errors } });
    this.errors = errors;
  }
}

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(s) {
  if (!DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function check(node, value, path, errors) {
  if (value === undefined || value === null || value === '') {
    if (node.required) errors.push(`${path} is required`);
    return node.default !== undefined ? node.default : undefined;
  }
  switch (node.type) {
    case 'string': {
      if (typeof value !== 'string') return errors.push(`${path} must be text`), undefined;
      const s = value.replace(CONTROL, '').trim();
      if (!s) return node.required ? (errors.push(`${path} is required`), undefined) : undefined;
      if (node.maxLength && s.length > node.maxLength) return errors.push(`${path} is longer than ${node.maxLength} characters`), undefined;
      if (node.minLength && s.length < node.minLength) return errors.push(`${path} is shorter than ${node.minLength} characters`), undefined;
      if (node.enum && !node.enum.includes(s)) return errors.push(`${path} must be one of ${node.enum.join(', ')}`), undefined;
      if (node.format === 'email' && !EMAIL.test(s)) return errors.push(`${path} is not a valid email`), undefined;
      if (node.format === 'date' && !isRealDate(s)) return errors.push(`${path} must be a date as YYYY-MM-DD`), undefined;
      if (node.format === 'currency' && !/^[A-Z]{3}$/.test(s)) return errors.push(`${path} must be a 3-letter currency code`), undefined;
      return node.format === 'email' ? s.toLowerCase() : s;
    }
    case 'number':
    case 'integer': {
      const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
      if (!Number.isFinite(n)) return errors.push(`${path} must be a number`), undefined;
      if (node.type === 'integer' && !Number.isInteger(n)) return errors.push(`${path} must be a whole number`), undefined;
      if (node.min !== undefined && n < node.min) return errors.push(`${path} must be at least ${node.min}`), undefined;
      if (node.max !== undefined && n > node.max) return errors.push(`${path} must be at most ${node.max}`), undefined;
      return n;
    }
    case 'boolean':
      if (typeof value !== 'boolean') return errors.push(`${path} must be true or false`), undefined;
      return value;
    case 'array': {
      if (!Array.isArray(value)) return errors.push(`${path} must be a list`), undefined;
      if (node.maxItems && value.length > node.maxItems) return errors.push(`${path} has more than ${node.maxItems} items`), undefined;
      if (node.minItems && value.length < node.minItems) return errors.push(`${path} needs at least ${node.minItems} item(s)`), undefined;
      return value.map((v, i) => check(node.items, v, `${path}[${i}]`, errors));
    }
    case 'object':
      return checkObject(node, value, path, errors);
    default:
      throw new Error(`Unknown schema type ${node.type}`);
  }
}

function checkObject(node, value, path, errors) {
  if (typeof value !== 'object' || Array.isArray(value)) return errors.push(`${path || 'input'} must be an object`), undefined;
  const props = node.properties || {};
  for (const k of Object.keys(value)) {
    if (!Object.prototype.hasOwnProperty.call(props, k)) errors.push(`${path ? `${path}.` : ''}${k} is not an allowed field`);
  }
  const out = {};
  for (const [k, child] of Object.entries(props)) {
    const v = check(child, value[k], path ? `${path}.${k}` : k, errors);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** Returns the cleaned input, or throws WriteToolValidationError listing every problem. */
function validateInput(schema, raw) {
  const errors = [];
  const out = checkObject({ properties: schema.properties }, raw ?? {}, '', errors);
  if (errors.length) throw new WriteToolValidationError(errors);
  return out;
}

/** JSON schema (what the model sees) from the same definition, so the two cannot drift. */
function toJsonSchema(node) {
  const t = node.type === 'integer' ? 'integer' : node.type;
  const base = { type: t };
  if (node.description) base.description = node.description;
  if (node.enum) base.enum = node.enum;
  if (node.maxLength) base.maxLength = node.maxLength;
  if (node.min !== undefined) base.minimum = node.min;
  if (node.max !== undefined) base.maximum = node.max;
  if (node.format === 'email') base.format = 'email';
  if (node.format === 'date') base.format = 'date';
  if (node.type === 'array') {
    base.items = toJsonSchema(node.items);
    if (node.maxItems) base.maxItems = node.maxItems;
    if (node.minItems) base.minItems = node.minItems;
  }
  if (node.type === 'object') {
    base.properties = Object.fromEntries(Object.entries(node.properties).map(([k, v]) => [k, toJsonSchema(v)]));
    base.required = Object.entries(node.properties).filter(([, v]) => v.required).map(([k]) => k);
    base.additionalProperties = false;
  }
  return base;
}

module.exports = { validateInput, toJsonSchema, WriteToolValidationError };
