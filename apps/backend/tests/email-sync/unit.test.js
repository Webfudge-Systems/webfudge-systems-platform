'use strict';

/** G9 email sync: pure helpers + provider adapters against a fake fetch (nothing touches Google or Microsoft). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

process.env.CONNECT_CREDENTIALS_KEY = crypto.randomBytes(32).toString('base64');
const { renderMerge, textToHtml, MERGE_FIELDS } = require('../../src/utils/email-sync/merge');
const { applyTracking, verifyClick, newTrackingId, clickUrl } = require('../../src/utils/email-sync/tracking');
const { signState, verifyState, missingConfig, emailConfig } = require('../../src/utils/email-sync/config');
const { buildMime } = require('../../src/utils/email-sync/mime');
const { gmailAdapter, outlookAdapter, ProviderError, parseAddresses } = require('../../src/utils/email-sync/providers');
const { encryptCredentials, decryptCredentials } = require('../../src/utils/connect-crypto');

const cfg = emailConfig({
  PUBLIC_URL: 'https://api.example.test', GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec',
  MS_CLIENT_ID: 'mid', MS_CLIENT_SECRET: 'msec', EMAIL_TRACKING_SECRET: 'track-secret',
});

test('merge fields: values, fallbacks, escaping, unresolved and unknown fields', () => {
  const ctx = { lead: { companyName: 'Sharma <Traders>' }, contact: { firstName: '', lastName: 'Rao' }, user: { firstName: 'Asha' } };
  const r = renderMerge('Hi {{contact.firstName|there}}, {{lead.companyName}} / {{user.firstName}} / {{contact.fullName}}', ctx);
  assert.equal(r.text, 'Hi there, Sharma <Traders> / Asha / Rao');
  assert.deepEqual(r.unresolved, []);
  assert.equal(renderMerge('{{lead.companyName}}', ctx, { html: true }).text, 'Sharma &lt;Traders&gt;');
  const bad = renderMerge('{{contact.firstName}} {{user.passwordHash}} {{lead.phone}}', ctx);
  assert.deepEqual(bad.unresolved.sort(), ['contact.firstName', 'lead.phone', 'user.passwordHash']);
  assert.ok(!MERGE_FIELDS.includes('user.passwordHash'));
});

test('textToHtml escapes markup and links URLs', () => {
  const h = textToHtml('<script>x</script>\nSee https://a.test/p?x=1&y=2');
  assert.ok(!h.includes('<script>'));
  assert.ok(h.includes('<br>') && h.includes('<a href="https://a.test/p?x=1&amp;y=2">'));
});

test('tracking: links are rewritten and signed, the pixel is appended, tampering is refused', () => {
  const id = newTrackingId();
  const html = applyTracking('<p><a href="https://site.test/a?x=1&amp;y=2">go</a> <a href="mailto:a@b.co">m</a></p>', id, cfg);
  assert.ok(html.includes(`${cfg.publicUrl}/api/email-track/o/${id}.gif`));
  assert.ok(html.includes('mailto:a@b.co'), 'mailto links are left alone');
  const m = html.match(/href="([^"]+email-track\/c\/[^"]+)"/);
  assert.ok(m, 'link rewritten');
  const u = new URL(m[1]);
  assert.equal(verifyClick(id, u.searchParams.get('u'), u.searchParams.get('s'), cfg), 'https://site.test/a?x=1&y=2');
  assert.equal(verifyClick(id, u.searchParams.get('u'), 'bad-signature', cfg), null);
  assert.equal(verifyClick(newTrackingId(), u.searchParams.get('u'), u.searchParams.get('s'), cfg), null, 'signature is bound to the tracking id');
  const evil = Buffer.from('javascript:alert(1)').toString('base64url');
  assert.equal(verifyClick(id, evil, new URL(clickUrl(id, 'javascript:alert(1)', cfg)).searchParams.get('s'), cfg), null, 'non-http schemes never redirect');
});

test('signed OAuth state expires and rejects tampering', () => {
  const t = signState({ o: 1, u: 2, p: 'google' }, 1000, cfg, 5000);
  assert.deepEqual({ o: verifyState(t, cfg, 5500).o, p: verifyState(t, cfg, 5500).p }, { o: 1, p: 'google' });
  assert.equal(verifyState(t, cfg, 7000), null, 'expired');
  const [b, s] = t.split('.');
  assert.equal(verifyState(`${Buffer.from('{"o":9,"exp":99999999999999}').toString('base64url')}.${s}`, cfg, 5500), null);
  assert.equal(verifyState(`${b}.x`, cfg, 5500), null);
});

test('missingConfig names the env vars, never values', () => {
  const empty = emailConfig({});
  assert.ok(missingConfig('google', empty).includes('GOOGLE_CLIENT_ID'));
  assert.ok(missingConfig('microsoft', empty).includes('MS_CLIENT_SECRET'));
  assert.deepEqual(missingConfig('google', cfg), []);
});

test('OAuth tokens round-trip through AES-256-GCM and are not readable in the stored form', () => {
  const enc = encryptCredentials({ accessToken: 'ya29.secret-access', refreshToken: '1//secret-refresh' });
  assert.ok(!enc.includes('secret'));
  assert.deepEqual(decryptCredentials(enc), { accessToken: 'ya29.secret-access', refreshToken: '1//secret-refresh' });
});

test('buildMime: headers, UTF-8 subject, no header injection', () => {
  const raw = buildMime({ from: 'Me <me@x.co>', to: ['a@b.co'], subject: 'Namaste ✓\r\nBcc: evil@x.co', text: 'hi', html: '<b>hi</b>', messageId: '<id@x.co>' });
  const head = raw.split('\r\n\r\n')[0];
  assert.ok(head.includes('Subject: =?UTF-8?B?'));
  assert.ok(!/^Bcc:/mi.test(head));
  assert.ok(head.includes('Message-ID: <id@x.co>') && raw.includes('multipart/alternative'));
});

function fakeFetch(routes) {
  const calls = [];
  const impl = async (url, opts = {}) => {
    calls.push({ url: String(url), method: opts.method || 'GET', body: opts.body, headers: opts.headers });
    for (const [match, fn] of routes) {
      if (String(url).includes(match)) {
        const r = typeof fn === 'function' ? fn(opts) : fn;
        const status = r.status || 200;
        return { ok: status < 400, status, text: async () => JSON.stringify(r.json ?? {}) };
      }
    }
    throw new Error(`unexpected request ${url}`);
  };
  impl.calls = calls;
  return impl;
}

test('Gmail adapter: auth URL, code exchange, refresh, listNew and send hit the documented endpoints', async () => {
  const f = fakeFetch([
    ['oauth2.googleapis.com/token', (o) => ({ json: String(o.body).includes('refresh_token') ? { access_token: 'a2', expires_in: 3600 } : { access_token: 'a1', refresh_token: 'r1', expires_in: 3600 } })],
    ['openidconnect.googleapis.com/v1/userinfo', { json: { email: 'Rep@Corp.test' } }],
    ['/gmail/v1/users/me/messages/send', { json: { id: 'sent1', threadId: 't1' } }],
    ['/gmail/v1/users/me/messages/m1', { json: { id: 'm1', threadId: 't9', snippet: 'Hello there', internalDate: '1700000000000', payload: { headers: [{ name: 'From', value: 'Lead <lead@acme.test>' }, { name: 'To', value: 'rep@corp.test' }, { name: 'Subject', value: 'Re: quote' }, { name: 'Message-ID', value: '<abc@acme.test>' }] } } }],
    ['/gmail/v1/users/me/messages?', { json: { messages: [{ id: 'm1' }] } }],
  ]);
  const a = gmailAdapter({ fetchImpl: f, cfg, now: () => 1700000100000 });
  const url = new URL(a.authUrl({ state: 'S' }));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.ok(url.searchParams.get('scope').includes('gmail.send') && url.searchParams.get('scope').includes('gmail.readonly'));
  assert.equal(url.searchParams.get('redirect_uri'), 'https://api.example.test/api/crm-email/oauth/callback/google');

  const t = await a.exchangeCode({ code: 'c' });
  assert.deepEqual({ ...t, expiresAt: undefined }, { accessToken: 'a1', refreshToken: 'r1', expiresAt: undefined, email: 'rep@corp.test' });
  assert.equal((await a.refresh({ refreshToken: 'r1' })).refreshToken, 'r1', 'keeps the refresh token Google does not re-send');

  const l = await a.listNew({ accessToken: 'a1', accountEmail: 'rep@corp.test', cursor: null });
  assert.equal(l.messages[0].from, 'lead@acme.test');
  assert.deepEqual(l.messages[0].to, ['rep@corp.test']);
  assert.equal(l.messages[0].rfcMessageId, '<abc@acme.test>');
  assert.equal(l.cursor, '1700000100');

  const s = await a.send({ accessToken: 'a1', accountEmail: 'rep@corp.test', fromName: 'Rep', to: ['lead@acme.test'], subject: 'Hi', text: 't', html: '<p>t</p>' });
  assert.equal(s.providerMessageId, 'sent1');
  assert.match(s.rfcMessageId, /^<[0-9a-f-]+@corp\.test>$/);
  const sendCall = f.calls.find((c) => c.url.endsWith('/messages/send'));
  assert.equal(sendCall.headers.Authorization, 'Bearer a1');
  assert.ok(JSON.parse(sendCall.body).raw);
});

test('Gmail adapter: invalid_grant is an auth error', async () => {
  const f = fakeFetch([['oauth2.googleapis.com/token', { status: 400, json: { error: 'invalid_grant', error_description: 'Token has been revoked' } }]]);
  await assert.rejects(gmailAdapter({ fetchImpl: f, cfg }).refresh({ refreshToken: 'x' }), (e) => e instanceof ProviderError && e.authError === true);
});

test('Outlook adapter: auth URL, exchange, listNew mapping, draft-then-send', async () => {
  const f = fakeFetch([
    ['/oauth2/v2.0/token', { json: { access_token: 'ma1', refresh_token: 'mr1', expires_in: 3600 } }],
    ['graph.microsoft.com/v1.0/me?', { json: { mail: null, userPrincipalName: 'Rep@Corp.test' } }],
    ['/me/messages/D1/send', { status: 202, json: null }],
    ['/me/messages?$top', { json: { value: [{ id: 'o1', conversationId: 'c1', internetMessageId: '<x@y>', subject: 'Hello', bodyPreview: 'prev', from: { emailAddress: { address: 'Lead@Acme.test' } }, toRecipients: [{ emailAddress: { address: 'rep@corp.test' } }], ccRecipients: [], sentDateTime: '2026-12-01T10:00:00Z' }] } }],
    ['/me/messages', { json: { id: 'D1', internetMessageId: '<draft@corp>', conversationId: 'c2' } }],
  ]);
  const a = outlookAdapter({ fetchImpl: f, cfg, now: () => Date.parse('2026-12-02T00:00:00Z') });
  const u = new URL(a.authUrl({ state: 'S' }));
  assert.equal(u.pathname, '/common/oauth2/v2.0/authorize');
  assert.ok(u.searchParams.get('scope').includes('offline_access') && u.searchParams.get('scope').includes('Mail.Send'));
  assert.equal((await a.exchangeCode({ code: 'c' })).email, 'rep@corp.test');
  const l = await a.listNew({ accessToken: 'ma1', cursor: null });
  assert.deepEqual({ from: l.messages[0].from, id: l.messages[0].providerMessageId, rfc: l.messages[0].rfcMessageId }, { from: 'lead@acme.test', id: 'o1', rfc: '<x@y>' });
  const s = await a.send({ accessToken: 'ma1', to: ['lead@acme.test'], subject: 'S', html: '<p>x</p>' });
  assert.deepEqual(s, { providerMessageId: 'D1', rfcMessageId: '<draft@corp>', threadId: 'c2' });
});

test('parseAddresses handles display names and lists', () => {
  assert.deepEqual(parseAddresses('"A, B" <a@x.co>, c@y.co, a@x.co'), ['a@x.co', 'c@y.co']);
});
