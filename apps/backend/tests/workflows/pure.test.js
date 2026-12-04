'use strict';

/** P6 pure parts: trigger matching, conditions, templates, backoff, SSRF guard, AI draft normalizer. npm run test:workflows */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { matchesTrigger, TRIGGER_EVENT } = require('../../src/utils/workflows/events');
const { evaluate, renderTemplate } = require('../../src/utils/workflows/conditions');
const { assertSafeUrl, isPrivateIp } = require('../../src/utils/workflows/ssrf');
const { validateGraph, triggerEventOf } = require('../../src/utils/workflows/graph');
const { backoffMs } = require('../../src/utils/workflows/engine');
const { toGraph } = require('../../src/utils/workflows/generator');
const { ACTIONS } = require('../../src/utils/workflows/actions');

test('event → trigger matching', () => {
  assert.equal(matchesTrigger('lead.created', { source: 'website' }, { lead: { source: 'Website' } }), true);
  assert.equal(matchesTrigger('lead.created', { source: 'referral' }, { lead: { source: 'website' } }), false);
  assert.equal(matchesTrigger('lead.created', { source: 'any' }, { lead: {} }), true);
  assert.equal(matchesTrigger('deal.stage_changed', { fromStage: 'negotiation', toStage: 'won' }, { previous: { stage: 'negotiation' }, deal: { stage: 'won' } }), true);
  assert.equal(matchesTrigger('deal.stage_changed', { toStage: 'lost' }, { previous: { stage: 'negotiation' }, deal: { stage: 'won' } }), false);
  assert.equal(matchesTrigger('deal.updated', { field: 'value' }, { changed: ['stage'], deal: {} }), false);
  assert.equal(matchesTrigger('deal.won', {}, {}), true);
  assert.equal(matchesTrigger('task.overdue', { priority: 'high' }, { task: { priority: 'low' } }), false);
  assert.equal(matchesTrigger('message.received', { channel: 'any' }, { message: { channel: 'whatsapp' } }), true);
  assert.equal(matchesTrigger('nope.event', {}, {}), false);
  assert.ok(Object.values(TRIGGER_EVENT).every((e) => matchesTrigger(e, {}, { deal: {}, lead: {}, task: {}, message: {}, changed: [] }) || e === 'deal.updated'));
});

test('condition evaluation and templates', () => {
  const ctx = { deal: { stage: 'Won', value: 5000, name: 'Acme' }, lead: { status: '' } };
  assert.equal(evaluate({ field: 'deal.stage', operator: 'equals', value: 'won' }, ctx), true);
  assert.equal(evaluate({ field: 'deal.value', operator: 'greater_than', value: '1000' }, ctx), true);
  assert.equal(evaluate({ field: 'deal.value', operator: 'less_than', value: '1000' }, ctx), false);
  assert.equal(evaluate({ field: 'deal.name', operator: 'contains', value: 'cm' }, ctx), true);
  assert.equal(evaluate({ field: 'lead.status', operator: 'is_empty' }, ctx), true);
  assert.equal(evaluate({ field: 'deal.missing', operator: 'is_not_empty' }, ctx), false);
  assert.equal(evaluate({ field: 'deal.stage', operator: 'bogus' }, ctx), false);
  assert.equal(renderTemplate('Won: {{deal.name}} ({{ deal.value }}) {{x.y}}', ctx), 'Won: Acme (5000) ');
});

test('retry backoff is exponential and capped', () => {
  assert.deepEqual([1, 2, 3, 4].map(backoffMs), [30000, 60000, 120000, 240000]);
  assert.equal(backoffMs(30), 3600000);
});

test('SSRF guard blocks private, internal and odd URLs', async () => {
  const pub = () => [{ address: '93.184.216.34' }];
  const blocked = ['http://localhost/x', 'http://127.0.0.1/x', 'http://10.0.0.5/x', 'http://169.254.169.254/latest/meta-data', 'http://192.168.1.1', 'http://[::1]/x', 'http://[::ffff:127.0.0.1]/x',
    'ftp://example.com/x', 'file:///etc/passwd', 'https://user:pw@example.com', 'http://service.internal/x', 'not a url'];
  for (const u of blocked) await assert.rejects(assertSafeUrl(u, { lookup: pub }), (e) => e.code === 'URL_BLOCKED', u);
  await assert.rejects(assertSafeUrl('https://rebind.example.com', { lookup: () => [{ address: '10.1.2.3' }] }), (e) => e.code === 'URL_BLOCKED', 'DNS pointing inside');
  assert.ok((await assertSafeUrl('https://hooks.example.com/a', { lookup: pub })).address);
  assert.equal(isPrivateIp('172.16.0.1'), true);
  assert.equal(isPrivateIp('8.8.8.8'), false);
  process.env.WORKFLOW_WEBHOOK_ALLOWLIST = 'partner.com';
  try {
    await assert.rejects(assertSafeUrl('https://evil.com', { lookup: pub }), (e) => e.code === 'URL_BLOCKED');
    assert.ok(await assertSafeUrl('https://api.partner.com/h', { lookup: pub }));
  } finally {
    delete process.env.WORKFLOW_WEBHOOK_ALLOWLIST;
  }
});

test('graph validation and AI draft normalizer', () => {
  assert.ok(validateGraph({ nodes: [], edges: [] }, ACTIONS).length);
  const draft = toGraph({ trigger: { typeId: 'trigger_deal_won' }, steps: [{ typeId: 'action_create_project', config: { name: 'X' } }, { typeId: 'drop_database' }, { typeId: 'action_send_email', config: {} }] });
  assert.equal(draft.nodes.length, 3, 'unknown step dropped');
  assert.equal(triggerEventOf(draft), 'deal.won');
  assert.deepEqual(validateGraph(draft, ACTIONS), []);
  assert.equal(toGraph({ trigger: { typeId: 'trigger_bogus' }, steps: [] }), null);
  assert.ok(validateGraph({ nodes: [{ id: 'a', type: 'action', typeId: 'action_nope' }], edges: [] }, ACTIONS).length);
});
