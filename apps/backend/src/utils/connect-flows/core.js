'use strict';

/**
 * Connect (C13): chatbot flow core. Pure state machine: no database, no network.
 * All side effects go through an `io` object, so the same code runs live and as a dry run.
 *
 * Graph: { nodes: [{ id, type, position?, config }], edges: [{ id?, source, sourceHandle?, target }] }
 * The first hop is a `start` node. An edge leaves a node through a handle ('out' by default;
 * option id for buttons, branch id / 'else' for condition, 'error' for api_call).
 */

const NODE_TYPES = ['start', 'message', 'buttons', 'question', 'condition', 'api_call', 'assign', 'ai_agent', 'create_lead_deal', 'delay', 'end'];
const TRIGGER_TYPES = ['keyword', 'first_message', 'ad_click', 'outside_hours'];
const UNAVAILABLE_TRIGGERS = ['ad_click']; // C17 (click-to-WhatsApp ads) is not built yet
const VALIDATORS = ['text', 'number', 'phone', 'email', 'choice'];
const LIMITS = { maxStepsPerTurn: 25, maxTotalSteps: 200, maxRetries: 2, maxOptions: 10, maxText: 1000 };
const GLOBAL_STOP = new Set(['stop', 'cancel', 'quit', 'end']);
const GLOBAL_MENU = new Set(['menu', 'restart', 'start over']);
const DELAY_UNITS = { seconds: 1, minutes: 60, hours: 3600, days: 86400 };

const str = (v, n = LIMITS.maxText) => String(v ?? '').trim().slice(0, n);
const lc = (v) => String(v ?? '').trim().toLowerCase();
const outHandle = (e) => e.sourceHandle || 'out';

function nextOf(graph, nodeId, handle = 'out') {
  const e = (graph.edges || []).find((x) => x.source === nodeId && outHandle(x) === handle);
  return e ? e.target : null;
}
const nodeById = (graph, id) => (graph.nodes || []).find((n) => n.id === id) || null;

// ---- templating -------------------------------------------------------------------------------
function lookup(vars, path) {
  return String(path).split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), vars);
}
/** `{{name}}`, `{{contact.firstName}}`; unknown values render empty. Never evaluates code. */
const render = (tpl, vars) => String(tpl ?? '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, p) => { const v = lookup(vars, p); return v == null || typeof v === 'object' ? '' : String(v); });

// ---- answer validation ------------------------------------------------------------------------
function validateAnswer(kind, text, node) {
  const t = str(text);
  if (!t) return { ok: false };
  switch (kind) {
    case 'number': {
      const n = Number(t.replace(/[,\s₹$]/g, ''));
      return Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
    }
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t) ? { ok: true, value: t.toLowerCase() } : { ok: false };
    case 'phone': {
      const d = t.replace(/[^\d+]/g, '');
      return /^\+?\d{8,15}$/.test(d) ? { ok: true, value: d } : { ok: false };
    }
    case 'choice': {
      const choices = (node.config.choices || []).map((c) => (typeof c === 'string' ? { id: c, title: c } : c));
      const hit = choices.find((c) => lc(c.id) === lc(t) || lc(c.title) === lc(t));
      return hit ? { ok: true, value: hit.title } : { ok: false };
    }
    default:
      return { ok: true, value: t };
  }
}

// ---- conditions -------------------------------------------------------------------------------
function cmp(op, left, right) {
  const l = left == null ? '' : left;
  switch (op) {
    case 'eq': return lc(l) === lc(right);
    case 'neq': return lc(l) !== lc(right);
    case 'contains': return lc(l).includes(lc(right));
    case 'gt': return Number(l) > Number(right);
    case 'gte': return Number(l) >= Number(right);
    case 'lt': return Number(l) < Number(right);
    case 'lte': return Number(l) <= Number(right);
    case 'exists': return String(l).trim() !== '';
    case 'empty': return String(l).trim() === '';
    case 'in': return String(right).split(',').map(lc).includes(lc(l));
    default: return false;
  }
}
function ruleHolds(rule, vars, io) {
  if (rule.kind === 'hours') return (io.isOpen ? io.isOpen() : true) === (rule.is !== 'closed');
  const left = rule.kind === 'contact' ? lookup(vars, `contact.${rule.field}`) : lookup(vars, rule.name || rule.field);
  return cmp(rule.op, left, rule.value);
}
const branchHolds = (b, vars, io) => {
  const rules = b.rules || [];
  if (!rules.length) return false;
  return b.match === 'any' ? rules.some((r) => ruleHolds(r, vars, io)) : rules.every((r) => ruleHolds(r, vars, io));
};

// ---- validation (builder + publish) -------------------------------------------------------------
function validateGraph(graph, { trigger } = {}) {
  const problems = [];
  const add = (nodeId, message) => problems.push({ nodeId: nodeId || null, message });
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
  const edges = Array.isArray(graph?.edges) ? graph.edges : [];
  if (!nodes.length) return [{ nodeId: null, message: 'The flow is empty.' }];
  const ids = new Set();
  for (const n of nodes) {
    if (!n.id || ids.has(n.id)) add(n.id, 'Duplicate or missing node id.');
    ids.add(n.id);
    if (!NODE_TYPES.includes(n.type)) add(n.id, `Unknown node type "${n.type}".`);
  }
  const starts = nodes.filter((n) => n.type === 'start');
  if (starts.length !== 1) add(null, 'The flow needs exactly one Start node.');
  for (const e of edges) {
    if (!ids.has(e.source) || !ids.has(e.target)) add(null, 'A connection points to a missing node.');
  }
  const has = (id, h = 'out') => edges.some((e) => e.source === id && outHandle(e) === h);
  for (const n of nodes) {
    const c = n.config || {};
    switch (n.type) {
      case 'start':
      case 'api_call':
      case 'create_lead_deal':
      case 'delay':
      case 'message':
        if (n.type === 'message' && !str(c.text)) add(n.id, 'Message text is empty.');
        if (n.type === 'api_call' && !str(c.url)) add(n.id, 'API call needs a URL.');
        if (n.type === 'delay' && !(Number(c.duration) > 0)) add(n.id, 'Delay needs a duration.');
        if (!has(n.id)) add(n.id, n.type === 'start' ? 'Connect the Start node to a first step.' : 'This step has no next step.');
        break;
      case 'question':
        if (!str(c.text)) add(n.id, 'Question text is empty.');
        if (!str(c.variable)) add(n.id, 'Choose a variable name to store the answer.');
        if (c.validate === 'choice' && !(c.choices || []).length) add(n.id, 'Add the allowed choices.');
        if (!has(n.id)) add(n.id, 'This step has no next step.');
        break;
      case 'buttons':
        if (!str(c.text)) add(n.id, 'Buttons need a message.');
        if (!(c.options || []).length) add(n.id, 'Add at least one option.');
        if ((c.options || []).length > LIMITS.maxOptions) add(n.id, `At most ${LIMITS.maxOptions} options.`);
        for (const o of c.options || []) {
          if (!str(o.title)) add(n.id, 'An option has no label.');
          if (!has(n.id, o.id)) add(n.id, `Option "${o.title || o.id}" has no next step.`);
        }
        break;
      case 'condition':
        if (!(c.branches || []).length) add(n.id, 'Add at least one branch.');
        for (const b of c.branches || []) if (!has(n.id, b.id)) add(n.id, `Branch "${b.label || b.id}" has no next step.`);
        if (!has(n.id, 'else')) add(n.id, 'The "otherwise" branch has no next step.');
        break;
      default:
    }
  }
  // reachability
  const start = starts[0];
  if (start) {
    const seen = new Set([start.id]);
    const queue = [start.id];
    while (queue.length) {
      const cur = queue.shift();
      for (const e of edges) if (e.source === cur && ids.has(e.target) && !seen.has(e.target)) { seen.add(e.target); queue.push(e.target); }
    }
    for (const n of nodes) if (!seen.has(n.id)) add(n.id, 'This step cannot be reached from Start.');
  }
  if (trigger) {
    if (!TRIGGER_TYPES.includes(trigger.type)) add(null, 'Choose a trigger.');
    else if (UNAVAILABLE_TRIGGERS.includes(trigger.type)) add(null, 'Click-to-WhatsApp ad triggers are not available yet.');
    else if (trigger.type === 'keyword' && !(trigger.config?.keywords || []).filter((k) => str(k)).length) add(null, 'Add at least one trigger keyword.');
  }
  return problems;
}

// ---- the stepper --------------------------------------------------------------------------------
const newState = (vars = {}) => ({ node: null, awaiting: null, variables: vars, steps: 0, retries: 0, status: 'active', refs: {} });

/**
 * Run the flow until it needs input, waits (delay), or ends.
 * @param {{graph, state, io, input?: {text?: string, payload?: string}}} a
 * @returns {Promise<{state, log: object[]}>} state.status: active | waiting_input | waiting_delay | completed | handoff | stopped | error
 */
async function advance({ graph, state, io, input = null, limits = LIMITS }) {
  const log = [];
  const st = state;
  const step = (node, data = {}) => log.push({ nodeId: node?.id ?? null, nodeType: node?.type ?? null, ...data });
  const end = (status, reason, node) => { st.status = status; st.awaiting = null; st.endedReason = reason; step(node, { event: 'end', reason }); return { state: st, log }; };

  if (!st.node) {
    const s = (graph.nodes || []).find((n) => n.type === 'start');
    if (!s) return end('error', 'no_start');
    st.node = s.id;
  }

  // 1. resume: consume the visitor's input at the node that asked for it
  if (st.awaiting) {
    const node = nodeById(graph, st.awaiting.nodeId);
    const text = str(input?.text);
    const payload = str(input?.payload, 80);
    if (!node) return end('error', 'missing_node');
    if (node.type === 'buttons') {
      const opts = node.config.options || [];
      const hit = opts.find((o) => o.id === payload) || opts.find((o) => lc(o.title) === lc(text)) || (/^\d+$/.test(text) ? opts[Number(text) - 1] : null);
      if (!hit) return retry(node, 'Please choose one of the options.');
      st.variables[node.config.variable || `${node.id}_choice`] = hit.title;
      step(node, { event: 'answer', input: hit.title });
      st.awaiting = null; st.retries = 0;
      st.node = nextOf(graph, node.id, hit.id);
    } else {
      const v = validateAnswer(node.config.validate || 'text', text, node);
      if (!v.ok) return retry(node, node.config.retryText || validationHint(node.config.validate));
      st.variables[node.config.variable] = v.value;
      step(node, { event: 'answer', input: node.config.validate === 'phone' || node.config.validate === 'email' ? '[redacted]' : String(v.value).slice(0, 80) });
      if (node.config.saveTo?.field) {
        try { await io.saveField(node.config.saveTo.entity || 'contact', node.config.saveTo.field, v.value, st); step(node, { event: 'saved', to: `${node.config.saveTo.entity || 'contact'}.${node.config.saveTo.field}` }); }
        catch (e) { step(node, { event: 'save_failed', error: String(e.message || e).slice(0, 200) }); }
      }
      st.awaiting = null; st.retries = 0;
      st.node = nextOf(graph, node.id);
    }
  }

  async function retry(node, hint) {
    st.retries += 1;
    if (st.retries > limits.maxRetries) {
      await io.send({ type: 'text', body: 'Sorry, I could not understand that. Let me connect you with a teammate.' });
      await io.assign({ userId: null, reason: 'unanswered' }, st);
      return end('handoff', 'too_many_invalid_answers', node);
    }
    step(node, { event: 'invalid', input: '[redacted]' });
    await io.send({ type: 'text', body: hint });
    await io.send(promptOf(node, st));
    return { state: st, log };
  }

  // 2. walk
  st.status = 'active'; delete st.resumeInSeconds;
  let turn = 0;
  while (st.node) {
    const node = nodeById(graph, st.node);
    if (!node) return end('error', 'missing_node');
    turn += 1; st.steps += 1;
    if (turn > limits.maxStepsPerTurn || st.steps > limits.maxTotalSteps) {
      await io.send({ type: 'text', body: 'Let me connect you with a teammate who can help.' }).catch(() => {});
      await io.assign({ userId: null, reason: 'loop_guard' }, st).catch(() => {});
      return end('handoff', 'loop_guard', node);
    }
    const c = node.config || {};
    switch (node.type) {
      case 'start':
        st.node = nextOf(graph, node.id);
        break;
      case 'message':
        await io.send({ type: 'text', body: render(c.text, st.variables) });
        step(node, { event: 'sent' });
        st.node = nextOf(graph, node.id);
        break;
      case 'buttons':
      case 'question':
        await io.send(promptOf(node, st));
        step(node, { event: 'asked' });
        st.awaiting = { nodeId: node.id }; st.retries = 0; st.status = 'waiting_input';
        return { state: st, log };
      case 'condition': {
        const hit = (c.branches || []).find((b) => branchHolds(b, st.variables, io));
        step(node, { event: 'branch', branch: hit ? hit.id : 'else' });
        st.node = nextOf(graph, node.id, hit ? hit.id : 'else');
        break;
      }
      case 'api_call': {
        let handle = 'out';
        try {
          const res = await io.apiCall({ method: c.method, url: render(c.url, st.variables), body: c.body ? render(c.body, st.variables) : undefined, headers: c.headers }, st);
          if (c.saveAs) st.variables[c.saveAs] = c.responsePath ? lookup(res.json, c.responsePath) : res.json;
          step(node, { event: 'api_ok', status: res.status, host: safeHost(render(c.url, st.variables)) });
        } catch (e) {
          handle = has2(graph, node.id, 'error') ? 'error' : 'out';
          step(node, { event: 'api_failed', error: String(e.code || e.message || e).slice(0, 120), host: safeHost(render(c.url, st.variables)) });
        }
        st.node = nextOf(graph, node.id, handle);
        break;
      }
      case 'create_lead_deal': {
        const r = await io.createLeadDeal({ createDeal: c.createDeal !== false, dealName: render(c.dealName || 'Chat enquiry', st.variables), dealValue: Number(render(c.dealValue || '', st.variables)) || 0 }, st);
        st.refs = { ...st.refs, ...r };
        step(node, { event: 'lead_deal', leadId: r?.leadId ?? null, dealId: r?.dealId ?? null });
        st.node = nextOf(graph, node.id);
        break;
      }
      case 'delay': {
        const secs = Math.max(1, Math.round(Number(c.duration) * (DELAY_UNITS[c.unit] || 60)));
        const next = nextOf(graph, node.id);
        step(node, { event: 'delay', seconds: secs });
        st.node = next;
        if (await io.delay(secs, st)) break; // dry run: skip the wait and keep walking
        st.status = 'waiting_delay'; st.resumeInSeconds = secs;
        return { state: st, log };
      }
      case 'assign':
        if (c.message) await io.send({ type: 'text', body: render(c.message, st.variables) });
        await io.assign({ userId: c.userId || null, reason: 'flow' }, st);
        step(node, { event: 'assigned' });
        return end('handoff', 'assigned', node);
      case 'ai_agent': { // the AI carries the chat from here; a person gets it when the AI cannot run
        if (c.message) await io.send({ type: 'text', body: render(c.message, st.variables) });
        const taken = await io.aiTakeOver({ goal: render(c.goal, st.variables) }, st);
        if (taken?.ok === false) {
          step(node, { event: 'ai_unavailable', error: String(taken.message || '').slice(0, 200) });
          await io.assign({ userId: null, reason: 'ai_unavailable' }, st);
          return end('handoff', 'ai_unavailable', node);
        }
        step(node, { event: 'ai_took_over' });
        return end('handoff', 'ai_agent', node);
      }
      case 'end':
        if (c.text) await io.send({ type: 'text', body: render(c.text, st.variables) });
        return end('completed', 'finished', node);
      default:
        return end('error', 'unknown_node');
    }
  }
  return end('completed', 'finished', null);
}

const has2 = (graph, id, h) => (graph.edges || []).some((e) => e.source === id && outHandle(e) === h);
const safeHost = (u) => { try { return new URL(u).host; } catch { return null; } };
const validationHint = (k) => ({ number: 'Please enter a number.', email: 'Please enter a valid email address.', phone: 'Please enter a valid phone number.', choice: 'Please pick one of the choices.' }[k] || 'Sorry, I did not get that. Could you try again?');

/** The outbound message for a question / buttons node (provider-neutral shape). */
function promptOf(node, st) {
  const c = node.config || {};
  const text = render(c.text, st.variables);
  if (node.type === 'buttons') {
    const options = (c.options || []).map((o) => ({ id: o.id, title: str(o.title, 24), ...(o.description ? { description: str(o.description, 72) } : {}) }));
    return { type: 'interactive', body: text, interactive: { kind: c.style === 'list' || options.length > 3 ? 'list' : 'buttons', body: text, options } };
  }
  if (c.validate === 'choice' && (c.choices || []).length) {
    const options = c.choices.map((x, i) => (typeof x === 'string' ? { id: `c${i}`, title: str(x, 24) } : { id: x.id, title: str(x.title, 24) }));
    return { type: 'interactive', body: text, interactive: { kind: options.length > 3 ? 'list' : 'buttons', body: text, options } };
  }
  return { type: 'text', body: text };
}

module.exports = {
  NODE_TYPES, TRIGGER_TYPES, UNAVAILABLE_TRIGGERS, VALIDATORS, LIMITS, GLOBAL_STOP, GLOBAL_MENU, DELAY_UNITS,
  nextOf, nodeById, render, validateAnswer, cmp, validateGraph, newState, advance, promptOf, str, lc,
};
