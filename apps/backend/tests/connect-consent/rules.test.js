'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseKeyword, evaluateSend, resolveCategory } = require('../../src/utils/connect-consent-rules');

test('parseKeyword: stop variants (English + Hindi), exact message only', () => {
  for (const t of ['STOP', ' stop ', 'Unsubscribe', 'CANCEL', 'opt out', 'Opt-Out', 'optout', 'band karo', 'Band Kar Do', 'mat bhejo', 'STOP!', 'बंद करो', 'रोको']) {
    assert.equal(parseKeyword(t), 'stop', t);
  }
});
test('parseKeyword: start variants', () => {
  for (const t of ['START', 'subscribe', 'Opt in', 'unstop', 'shuru karo', 'शुरू करो']) assert.equal(parseKeyword(t), 'start', t);
});
test('parseKeyword: ordinary sentences are not keywords', () => {
  for (const t of ['please do not stop the order', 'cancel my order #12', 'stop by tomorrow', 'hello', '', null, undefined, 'yes']) assert.equal(parseKeyword(t), null, String(t));
});

const P = { requireOptInForMarketing: true, blockNonMarketingOnOptOut: true };
test('evaluateSend matrix (default policy)', () => {
  const cases = [
    ['marketing', 'opted_in', true], ['marketing', 'unknown', false], ['marketing', 'opted_out', false],
    ['utility', 'opted_in', true], ['utility', 'unknown', true], ['utility', 'opted_out', false],
    ['service', 'unknown', true], ['service', 'opted_out', false],
    ['authentication', 'opted_out', true], ['authentication', 'unknown', true],
    ['bogus', 'unknown', false], [undefined, 'opted_in', true], [undefined, 'unknown', false],
  ];
  for (const [category, status, ok] of cases) assert.equal(evaluateSend({ policy: P, status, category }).allowed, ok, `${category}/${status}`);
});
test('evaluateSend: policy off still never sends marketing to opted_out; non-marketing optional', () => {
  assert.equal(evaluateSend({ policy: { requireOptInForMarketing: false, blockNonMarketingOnOptOut: true }, status: 'unknown', category: 'marketing' }).allowed, true);
  assert.equal(evaluateSend({ policy: { requireOptInForMarketing: false }, status: 'opted_out', category: 'marketing' }).allowed, false);
  assert.equal(evaluateSend({ policy: { ...P, blockNonMarketingOnOptOut: false }, status: 'opted_out', category: 'service' }).allowed, true);
});
test('resolveCategory is fail-closed', () => {
  assert.equal(resolveCategory({ type: 'text', body: 'hi' }), 'service');
  assert.equal(resolveCategory({ type: 'text', category: 'marketing' }), 'marketing');
  assert.equal(resolveCategory({ type: 'text', category: 'authentication' }), 'service'); // client cannot downgrade to a looser category on free text
  assert.equal(resolveCategory({ type: 'template', template: { name: 'x' } }), 'marketing');
  assert.equal(resolveCategory({ type: 'template', template: { category: 'utility' } }), 'utility');
  assert.equal(resolveCategory({ type: 'template', template: { category: 'weird' } }), 'marketing');
});
