'use strict';

/** Connect C12: pure helpers (no Strapi, no network). npm run test:connect-email-sms */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../src/utils/connect-email/parse');
const G = require('../../src/utils/connect-sms/gupshup-sms');
const { gmailAdapter } = require('../../src/utils/email-sync/providers');

test('Message-ID / References: nearest ancestor first, brackets stripped, de-duplicated', () => {
  assert.equal(P.normalizeMessageId(' <a@x.com> '), 'a@x.com');
  assert.equal(P.normalizeMessageId(''), null);
  assert.deepEqual(P.referenceIds('<c@x>', '<a@x> <b@x> <c@x>'), ['c@x', 'b@x', 'a@x']);
  assert.deepEqual(P.referenceIds(null, null), []);
});

test('subjects: Re/Fwd prefixes collapse for threading, replies get one Re:', () => {
  assert.equal(P.subjectKey('RE: Fwd:  Order   12'), 'order 12');
  assert.equal(P.replySubject('Order 12'), 'Re: Order 12');
  assert.equal(P.replySubject('RE: Order 12'), 'RE: Order 12');
  assert.equal(P.replySubject(''), 'Re: (no subject)');
  assert.equal(P.cleanSubject('Hi\r\nBcc: evil@x.com'), 'Hi Bcc: evil@x.com', 'header injection neutralised');
});

test('quoted history is trimmed, but never to nothing', () => {
  assert.equal(P.stripQuoted('Thanks!\n\nOn Mon, 1 Jan 2026 at 10:00, Asha <a@x.com> wrote:\n> hi\n> there'), 'Thanks!');
  assert.equal(P.stripQuoted('Yes\n-----Original Message-----\nFrom: a\nSent: b'), 'Yes');
  assert.equal(P.stripQuoted('Line 1\n> quoted\n> more'), 'Line 1');
  assert.equal(P.stripQuoted('> only a quote'), '> only a quote');
});

test('inbound payload mapping: field spellings, html fallback, auto-reply detection', () => {
  const m = P.mapInbound({ from: 'Asha Rao <Asha@X.com>', to: ['support@acme.com'], subject: ' Help ', html: '<p>Hello&nbsp;there</p>', message_id: '<m1@x>', in_reply_to: '<m0@x>', headers: { 'Auto-Submitted': 'auto-replied' } });
  assert.deepEqual([m.from, m.fromName, m.to, m.subject, m.messageId, m.inReplyTo, m.auto], ['asha@x.com', 'Asha Rao', ['support@acme.com'], 'Help', 'm1@x', 'm0@x', true]);
  assert.equal(m.bodyText, 'Hello there');
  assert.equal(P.mapInbound({ from: 'a@x.com', text: 'hi', headers: { Precedence: 'bulk' } }).auto, true);
  assert.equal(P.mapInbound({ from: 'a@x.com', text: 'hi' }).auto, false);
  assert.equal(P.mapInbound({}).from, null);
});

test('Gupshup SMS: DLT fields in the request, password never in a recorded call, response + callback parsing', async () => {
  const creds = { userId: 'user-1', password: 'secret-pw', senderId: 'ACMEIN', principalEntityId: '1101234567890' };
  const req = G.buildSendRequest({ creds, to: '+919812345678', text: 'Your OTP is 4821', dltTemplateId: '1107161234567890123' });
  assert.deepEqual([req.form.send_to, req.form.mask, req.form.principalEntityId, req.form.dltTemplateId, req.form.msg_type], ['919812345678', 'ACMEIN', '1101234567890', '1107161234567890123', 'TEXT']);
  assert.equal(G.buildSendRequest({ creds, to: '+919812345678', text: 'नमस्ते' }).form.msg_type, 'UNICODE_TEXT');
  assert.throws(() => G.buildSendRequest({ creds: {}, to: '+919812345678', text: 'x' }), { code: 'NOT_CONFIGURED' });
  assert.throws(() => G.buildSendRequest({ creds, to: '12', text: 'x' }), { code: 'BAD_RECIPIENT' });
  assert.throws(() => G.buildSendRequest({ creds, to: '+919812345678', text: '  ' }), { code: 'EMPTY' });

  const t = G.createMockTransport();
  const ok = G.parseSendResponse(await t(req));
  assert.match(ok.providerMessageId, /^mock-sms-/);
  assert.equal(JSON.stringify(t.calls).includes('secret-pw'), false, 'mock transport masks the password');
  assert.throws(() => G.parseSendResponse({ response: { status: 'error', id: '102', details: 'Invalid number' } }), (e) => e.transient === false);
  assert.throws(() => G.parseSendResponse({ response: { status: 'error', details: 'Gateway busy, try again' } }), (e) => e.transient === true);

  assert.deepEqual(G.parseWebhook({ externalId: 'x1', status: 'DELIVERED' }), { kind: 'status', providerMessageId: 'x1', status: 'delivered', errorMessage: null });
  assert.equal(G.parseWebhook({ externalId: 'x1', status: 'DND', cause: 'NDNC' }).status, 'failed');
  assert.equal(G.parseWebhook({ mobile: '919812345678', message: 'STOP' }).kind, 'message');
  assert.equal(G.parseWebhook({ foo: 1 }).kind, 'ignored');
});

test('Gmail adapter (fake fetch, no network): withBody asks for the full message + threading headers and decodes the text part', async () => {
  const urls = [];
  const b64 = (s) => Buffer.from(s).toString('base64url');
  const fetchImpl = async (url) => {
    urls.push(String(url));
    const body = String(url).includes('/messages?')
      ? { messages: [{ id: 'g1' }] }
      : { id: 'g1', threadId: 't1', internalDate: String(Date.parse('2026-12-09T10:00:00Z')), snippet: 'snip', payload: { mimeType: 'multipart/alternative', headers: [{ name: 'From', value: 'Asha <a@x.com>' }, { name: 'To', value: 'support@acme.com' }, { name: 'Subject', value: 'Hi' }, { name: 'Message-ID', value: '<m1@x>' }, { name: 'In-Reply-To', value: '<m0@x>' }, { name: 'References', value: '<m0@x>' }], parts: [{ mimeType: 'text/plain', body: { data: b64('Hello body') } }, { mimeType: 'text/html', body: { data: b64('<p>Hello</p>') } }] } };
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  };
  const a = gmailAdapter({ fetchImpl, cfg: { google: { clientId: 'c', clientSecret: 's' }, redirectUri: () => 'https://x/cb' }, now: () => 1700000100000 });
  const plain = await a.listNew({ accessToken: 't' });
  assert.ok(urls.some((u) => u.includes('format=metadata')) && !('bodyText' in plain.messages[0]));
  urls.length = 0;
  const full = await a.listNew({ accessToken: 't', withBody: true });
  assert.ok(urls.some((u) => u.includes('format=full') && u.includes('References')));
  assert.deepEqual([full.messages[0].bodyText, full.messages[0].inReplyTo, full.messages[0].references, full.messages[0].auto], ['Hello body', '<m0@x>', '<m0@x>', false]);
});
