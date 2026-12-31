'use strict';

/** Connect C13: flow core (pure state machine, no database). npm run test:connect-flows */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../../src/utils/connect-flows/core');
const { TEMPLATES } = require('../../src/utils/connect-flows/templates');

const n = (id, type, config = {}) => ({ id, type, position: { x: 0, y: 0 }, config });
const e = (source, target, sourceHandle) => ({ source, target, ...(sourceHandle ? { sourceHandle } : {}) });
const mkIo = (over = {}) => {
  const sent = []; const saved = []; const calls = [];
  return { sent, saved, calls, io: {
    isOpen: () => true,
    send: async (m) => { sent.push(m); },
    saveField: async (en, f, v) => { saved.push([en, f, v]); },
    apiCall: async (r) => { calls.push(r); return { status: 200, json: { status: 'shipped' } }; },
    createLeadDeal: async (c) => { calls.push({ lead: c }); return { leadId: 1, dealId: c.createDeal ? 2 : undefined }; },
    assign: async (a) => { calls.push({ assign: a }); },
    delay: async () => false,
    ...over,
  } };
};
const run = (graph, io, state = core.newState(), input = null) => core.advance({ graph, state, io, input });

test('message nodes render variables and end the flow', async () => {
  const { io, sent } = mkIo();
  const g = { nodes: [n('s', 'start'), n('m', 'message', { text: 'Hi {{contact.firstName}} {{missing}}!' }), n('x', 'end', { text: 'Bye' })], edges: [e('s', 'm'), e('m', 'x')] };
  const r = await run(g, io, core.newState({ contact: { firstName: 'Asha' } }));
  assert.deepEqual(sent.map((m) => m.body), ['Hi Asha !', 'Bye']);
  assert.equal(r.state.status, 'completed');
});

test('buttons: sends an interactive message, routes by option id, title or number, rejects unknown input', async () => {
  const g = { nodes: [n('s', 'start'), n('b', 'buttons', { text: 'Pick', variable: 'pick', options: [{ id: 'a', title: 'Alpha' }, { id: 'b', title: 'Beta' }] }), n('ma', 'message', { text: 'A!' }), n('mb', 'message', { text: 'B!' })],
    edges: [e('s', 'b'), e('b', 'ma', 'a'), e('b', 'mb', 'b')] };
  const { io, sent } = mkIo();
  let r = await run(g, io);
  assert.equal(r.state.status, 'waiting_input');
  assert.equal(sent[0].type, 'interactive');
  assert.deepEqual(sent[0].interactive.options.map((o) => o.id), ['a', 'b']);
  r = await run(g, io, r.state, { text: 'what?' });
  assert.equal(r.state.status, 'waiting_input', 'unknown input re-asks');
  assert.match(sent.at(-2).body, /choose one/i);
  r = await run(g, io, r.state, { payload: 'b', text: 'Beta' });
  assert.equal(sent.at(-1).body, 'B!');
  assert.equal(r.state.variables.pick, 'Beta');
  for (const input of [{ text: 'alpha' }, { text: '1' }]) {
    const s = await run(g, mkIo().io, (await run(g, mkIo().io)).state, input);
    assert.equal(s.state.variables.pick, 'Alpha');
  }
});

test('question validation: number, email, phone, choice; retries then hands over', async () => {
  for (const [validate, bad, good, want] of [['number', 'abc', '₹ 25,000', 25000], ['email', 'nope', 'A@B.io', 'a@b.io'], ['phone', '12', '+91 98765 43210', '+919876543210']]) {
    const g = { nodes: [n('s', 'start'), n('q', 'question', { text: 'Q?', variable: 'v', validate }), n('x', 'end')], edges: [e('s', 'q'), e('q', 'x')] };
    const { io } = mkIo();
    let r = await run(g, io);
    r = await run(g, io, r.state, { text: bad });
    assert.equal(r.state.status, 'waiting_input', `${validate} rejects ${bad}`);
    r = await run(g, io, r.state, { text: good });
    assert.equal(r.state.variables.v, want);
    assert.equal(r.state.status, 'completed');
  }
  const g = { nodes: [n('s', 'start'), n('q', 'question', { text: 'Q?', variable: 'v', validate: 'number' }), n('x', 'end')], edges: [e('s', 'q'), e('q', 'x')] };
  const { io, calls } = mkIo();
  let r = await run(g, io);
  for (let i = 0; i < 3; i++) r = await run(g, io, r.state, { text: 'x' });
  assert.equal(r.state.status, 'handoff');
  assert.deepEqual(calls.at(-1).assign.reason, 'unanswered');
  assert.equal(core.validateAnswer('choice', 'Red', { config: { choices: ['Red', 'Blue'] } }).value, 'Red');
  assert.equal(core.validateAnswer('choice', 'Green', { config: { choices: ['Red', 'Blue'] } }).ok, false);
});

test('question saves to a field, a failing save does not stop the flow', async () => {
  const g = { nodes: [n('s', 'start'), n('q', 'question', { text: 'City?', variable: 'city', saveTo: { entity: 'contact', field: 'custom:city' } }), n('x', 'end')], edges: [e('s', 'q'), e('q', 'x')] };
  const { io, saved } = mkIo();
  let r = await run(g, io);
  r = await run(g, io, r.state, { text: 'Pune' });
  assert.deepEqual(saved, [['contact', 'custom:city', 'Pune']]);
  const bad = mkIo({ saveField: async () => { throw new Error('boom'); } });
  r = await run(g, bad.io, (await run(g, bad.io)).state, { text: 'Pune' });
  assert.equal(r.state.status, 'completed');
  assert.ok(r.log.some((l) => l.event === 'save_failed'));
});

test('condition: variable, contact field and business hours branches', async () => {
  const g = { nodes: [n('s', 'start'), n('c', 'condition', { branches: [
      { id: 'h', label: 'hours', match: 'all', rules: [{ kind: 'hours', is: 'closed' }] },
      { id: 'big', label: 'big', match: 'all', rules: [{ kind: 'var', name: 'budget', op: 'gte', value: 100 }] },
      { id: 'vip', label: 'vip', match: 'any', rules: [{ kind: 'contact', field: 'email', op: 'contains', value: '@acme.com' }] }] }),
    n('mh', 'message', { text: 'closed' }), n('mb', 'message', { text: 'big' }), n('mv', 'message', { text: 'vip' }), n('me', 'message', { text: 'other' })],
    edges: [e('s', 'c'), e('c', 'mh', 'h'), e('c', 'mb', 'big'), e('c', 'mv', 'vip'), e('c', 'me', 'else')] };
  const go = async (vars, io = {}) => { const m = mkIo(io); await run(g, m.io, core.newState(vars)); return m.sent[0].body; };
  assert.equal(await go({ budget: 500 }), 'big');
  assert.equal(await go({ budget: 5, contact: { email: 'x@Acme.com' } }), 'vip');
  assert.equal(await go({ budget: 5 }), 'other');
  assert.equal(await go({ budget: 500 }, { isOpen: () => false }), 'closed');
});

test('api call: saves a response value, takes the error edge on failure, never logs the URL query or headers', async () => {
  const g = { nodes: [n('s', 'start'), n('a', 'api_call', { method: 'GET', url: 'https://api.test/o/{{id}}?token=SECRET', headers: '{"Authorization":"Bearer SECRET"}', saveAs: 'st', responsePath: 'status' }), n('ok', 'message', { text: 'S={{st}}' }), n('bad', 'message', { text: 'failed' })], edges: [e('s', 'a'), e('a', 'ok'), e('a', 'bad', 'error')] };
  const m = mkIo();
  const r = await run(g, m.io, core.newState({ id: 7 }));
  assert.equal(m.sent[0].body, 'S=shipped');
  assert.equal(m.calls[0].url, 'https://api.test/o/7?token=SECRET');
  const m2 = mkIo({ apiCall: async () => { throw Object.assign(new Error('x'), { code: 'HTTP_500' }); } });
  const r2 = await run(g, m2.io, core.newState({ id: 7 }));
  assert.equal(m2.sent[0].body, 'failed');
  assert.ok(!JSON.stringify([r.log, r2.log]).includes('SECRET'), 'log has no secrets');
});

test('assign ends the session as handoff; create lead/deal passes config; delay waits', async () => {
  const g = { nodes: [n('s', 'start'), n('l', 'create_lead_deal', { createDeal: true, dealName: 'Deal {{who}}' }), n('d', 'delay', { duration: 2, unit: 'minutes' }), n('as', 'assign', { message: 'Over to you' })], edges: [e('s', 'l'), e('l', 'd'), e('d', 'as')] };
  const m = mkIo();
  let r = await run(g, m.io, core.newState({ who: 'Z' }));
  assert.equal(m.calls[0].lead.dealName, 'Deal Z');
  assert.equal(r.state.status, 'waiting_delay');
  assert.equal(r.state.resumeInSeconds, 120);
  r = await run(g, m.io, r.state);
  assert.equal(r.state.status, 'handoff');
  assert.equal(m.sent.at(-1).body, 'Over to you');
});

test('loop guard stops cycles and hands over', async () => {
  const g = { nodes: [n('s', 'start'), n('a', 'message', { text: 'a' }), n('b', 'message', { text: 'b' })], edges: [e('s', 'a'), e('a', 'b'), e('b', 'a')] };
  const m = mkIo();
  const r = await run(g, m.io);
  assert.equal(r.state.status, 'handoff');
  assert.equal(r.state.endedReason, 'loop_guard');
  assert.ok(m.sent.length <= core.LIMITS.maxStepsPerTurn + 1);
});

test('validateGraph: unreachable nodes, missing next step, empty question, unavailable ad trigger', () => {
  const g = { nodes: [n('s', 'start'), n('q', 'question', { text: '', variable: '' }), n('m', 'message', { text: 'orphan' })], edges: [e('s', 'q')] };
  const msgs = core.validateGraph(g, { trigger: { type: 'ad_click', config: {} } }).map((p) => p.message).join('|');
  assert.match(msgs, /Question text is empty/);
  assert.match(msgs, /no next step/);
  assert.match(msgs, /cannot be reached/);
  assert.match(msgs, /not available yet/);
  assert.match(core.validateGraph({ nodes: [] })[0].message, /empty/);
});

test('every starter template is valid and its trigger is available', async () => {
  assert.equal(TEMPLATES.length, 5);
  for (const t of TEMPLATES) assert.deepEqual(core.validateGraph(t.graph, { trigger: t.trigger }), [], t.key);
});

test('Nexa takes the chat: gets the goal, and a person takes it when Nexa cannot run', async () => {
  const g = { nodes: [n('s', 'start'), n('a', 'ai_agent', { goal: 'Help {{contact.firstName}} choose a plan', message: 'One moment' })], edges: [e('s', 'a')] };
  const goals = [];
  const ok = mkIo({ aiTakeOver: async ({ goal }) => { goals.push(goal); return { ok: true }; } });
  const r = await run(g, ok.io, core.newState({ contact: { firstName: 'Asha' } }));
  assert.deepEqual(goals, ['Help Asha choose a plan']);
  assert.deepEqual(ok.sent.map((m) => m.body), ['One moment']);
  assert.equal(r.state.status, 'handoff');
  assert.equal(ok.calls.length, 0, 'no person is called in');

  const off = mkIo({ aiTakeOver: async () => ({ ok: false, message: 'not on this plan' }) });
  await run(g, off.io);
  assert.equal(off.calls[0].assign.reason, 'ai_unavailable');
});
