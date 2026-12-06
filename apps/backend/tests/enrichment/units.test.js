'use strict';

/** G25 pure units: GSTIN, SSRF-guarded fetch, website + LinkedIn adapters, duplicate grouping. No network, no Strapi. */

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { parseGstin, checksumChar, lookupGstin, mapProviderRow } = require('../../src/utils/enrichment/gstin');
const { safeGet } = require('../../src/utils/enrichment/safe-fetch');
const { parseHtml, fetchWebsite, normalizeWebsite, domainOf } = require('../../src/utils/enrichment/website');
const { parseLinkedInUrl, sizeBand, lookupLinkedIn } = require('../../src/utils/enrichment/linkedin');
const { findDuplicateGroups, similarity } = require('../../src/utils/enrichment/dedupe');
const { buildSuggestions, cleanValues } = require('../../src/utils/enrichment');

const withCheck = (first14) => first14 + checksumChar(first14);
const GSTIN = withCheck('27ABCDE1234F1Z');
const BAD = GSTIN.slice(0, 14) + (GSTIN[14] === '0' ? '1' : '0');
const publicLookup = async () => [{ address: '93.184.216.34' }];
const res = (status, body, headers = {}) => ({ status, headers: { get: (k) => headers[k.toLowerCase()] || null }, text: async () => body, body: null });

test('GSTIN: format, state code and check character', () => {
  const p = parseGstin(GSTIN.toLowerCase());
  assert.equal(p.valid, true);
  assert.equal(p.state, 'Maharashtra');
  assert.equal(p.pan, 'ABCDE1234F');
  assert.equal(parseGstin(BAD).valid, false, 'wrong check character');
  assert.equal(parseGstin('99ABCDE1234F1Z5').valid, false);
  assert.equal(parseGstin('00ABCDE1234F1Z5').valid, false, 'unknown state');
  assert.equal(parseGstin('hello').valid, false);
});

test('GSTIN lookup (mock provider): legal name, address and state fill the CRM fields; invalid numbers never look up', async () => {
  const out = await lookupGstin(GSTIN);
  assert.equal(out.valid, true);
  assert.equal(out.source, 'mock');
  assert.match(out.fields.companyName, /Abcde Traders Private Limited/);
  assert.equal(out.fields.state, 'Maharashtra');
  assert.ok(out.fields.address && out.fields.gstin === GSTIN);
  assert.equal((await lookupGstin(BAD)).valid, false);
  assert.equal(mapProviderRow({ lgnm: 'ACME LTD', pradr: { addr: { bno: '5', st: 'MG Road', dst: 'Pune', pncd: '411001' } }, sts: 'Active' }).city, 'Pune');
});

test('GSTIN http provider goes through the SSRF guard', async () => {
  Object.assign(process.env, { GSTIN_PROVIDER: 'http', GSTIN_API_URL: 'http://169.254.169.254/gst/{gstin}' });
  try {
    let called = 0;
    await assert.rejects(lookupGstin(GSTIN, { fetch: async () => { called += 1; return res(200, '{}'); } }), (e) => e.code === 'URL_BLOCKED');
    assert.equal(called, 0, 'nothing was fetched');
    process.env.GSTIN_API_URL = 'https://gst.example.test/v1/{gstin}';
    const ok = await lookupGstin(GSTIN, { lookup: publicLookup, fetch: async () => res(200, JSON.stringify({ data: { lgnm: 'REAL LTD', pradr: { addr: { dst: 'Pune' } } } }), { 'content-type': 'application/json' }) });
    assert.equal(ok.fields.companyName, 'REAL LTD');
    assert.equal(ok.source, 'gstin-provider');
  } finally {
    delete process.env.GSTIN_PROVIDER;
    delete process.env.GSTIN_API_URL;
  }
});

test('safeGet blocks private, loopback, metadata and credentialed URLs, and re-checks redirects', async () => {
  let calls = 0;
  const fetch = async () => { calls += 1; return res(200, 'ok', { 'content-type': 'text/html' }); };
  for (const u of ['http://127.0.0.1/', 'http://localhost:1337/', 'http://169.254.169.254/latest/meta-data', 'http://10.0.0.5/', 'http://[::1]/', 'http://user:pw@93.184.216.34/', 'ftp://93.184.216.34/', 'http://intranet.local/']) {
    await assert.rejects(safeGet(u, { fetch, lookup: publicLookup }), (e) => e.code === 'URL_BLOCKED', u);
  }
  assert.equal(calls, 0, 'no request was made for any blocked URL');
  // public host that resolves to a private address (DNS rebinding style)
  await assert.rejects(safeGet('https://evil.example.test/', { fetch, lookup: async () => [{ address: '10.1.2.3' }] }), (e) => e.code === 'URL_BLOCKED');
  // redirect into the internal network is refused before it is followed
  let hops = 0;
  const redirecting = async (url) => { hops += 1; return res(302, '', { location: 'http://169.254.169.254/' }); };
  await assert.rejects(safeGet('https://good.example.test/', { fetch: redirecting, lookup: publicLookup }), (e) => e.code === 'URL_BLOCKED');
  assert.equal(hops, 1);
  const ok = await safeGet('https://good.example.test/', { fetch, lookup: publicLookup });
  assert.equal(ok.status, 200);
});

test('website reader: title, description, LinkedIn company link, mail and phone; scripts ignored', async () => {
  const html = `<html><head><title>Acme &amp; Sons</title><meta name="description" content="We make steel fabrication parts."></head>
    <body><script>var x="steal"</script><a href="https://www.linkedin.com/company/acme-sons/">in</a><a href="mailto:Sales@Acme.test">m</a><a href="tel:+91 98765 43210">t</a>
    <p>Over 120 employees.</p></body></html>`;
  const p = parseHtml(html);
  assert.equal(p.title, 'Acme & Sons');
  assert.equal(p.linkedin, 'https://www.linkedin.com/company/acme-sons/');
  assert.deepEqual(p.emails, ['sales@acme.test']);
  assert.deepEqual(p.phones, ['+919876543210']);
  assert.ok(!/steal/.test(p.text) && /120 employees/.test(p.text));
  const site = await fetchWebsite('acme.test', { lookup: publicLookup, fetch: async () => res(200, html, { 'content-type': 'text/html; charset=utf-8' }) });
  assert.equal(site.ok, true);
  assert.equal(normalizeWebsite('acme.test'), 'https://acme.test/');
  assert.equal(domainOf('https://www.Acme.test/about'), 'acme.test');
  await assert.rejects(fetchWebsite('not a site'), (e) => e.code === 'BAD_WEBSITE');
});

test('LinkedIn: only company links, size bands, manual paste never fetches', async () => {
  assert.equal(parseLinkedInUrl('https://www.linkedin.com/in/someone'), null, 'people profiles are refused');
  assert.equal(parseLinkedInUrl('https://evil.test/company/acme'), null);
  assert.equal(parseLinkedInUrl('linkedin.com/company/Acme-Corp/about').slug, 'acme-corp');
  assert.equal(sizeBand('120'), '51-200');
  assert.equal(sizeBand('201-500 employees'), '201-500');
  assert.equal(sizeBand('lots'), null);
  const explode = async () => { throw new Error('must not fetch'); };
  const r = await lookupLinkedIn({ url: 'https://www.linkedin.com/company/acme', size: '48', industry: 'Textiles' }, { fetch: explode });
  assert.deepEqual([r.source, r.size, r.industry], ['manual', '11-50', 'Textiles']);
  const m = await lookupLinkedIn({ url: 'https://www.linkedin.com/company/acme' }, { fetch: explode });
  assert.equal(m.source, 'mock', 'mock provider outside production, still no fetch');
});

test('suggestions only propose differences; edits are validated', () => {
  const s = buildSuggestions({ companyName: 'Acme', city: 'Pune', state: '' }, { companyName: { value: 'ACME', source: 'gstin' }, city: { value: 'Mumbai', source: 'gstin' }, state: { value: 'Maharashtra', source: 'gstin' } });
  assert.deepEqual(Object.keys(s).sort(), ['city', 'state'], 'same name (case-insensitive) is not re-proposed');
  assert.equal(s.city.current, 'Pune');
  const c = cleanValues({ gstin: BAD, website: 'javascript:alert(1)', linkedIn: 'https://evil.test/company/x', employees: 'lots', city: 'Pune', bogus: 'x' });
  assert.deepEqual(c, { city: 'Pune' });
  assert.equal(cleanValues({ gstin: GSTIN.toLowerCase(), employees: '75' }).employees, '51-200');
});

test('duplicate groups: exact keys, fuzzy names, merge suggestion keeps the fullest record and lists fills', () => {
  const leads = [
    { id: 1, companyName: 'Sharma Traders Pvt Ltd', email: 'a@sharma.test', phone: '9876543210', city: 'Pune', state: 'Maharashtra', createdAt: '2026-01-02' },
    { id: 2, companyName: 'Sharma Traders', email: 'A@sharma.test', website: 'https://www.sharmatraders.test', city: 'Pune', createdAt: '2026-01-01' },
    { id: 3, companyName: 'Gupta Exports', gstin: GSTIN, createdAt: '2026-01-03' },
    { id: 4, companyName: 'Gupta Export House', gstin: GSTIN.toLowerCase(), city: 'Delhi', industry: 'Export', createdAt: '2026-01-04' },
    { id: 5, companyName: 'Verma Industries Limited', state: 'Gujarat' },
    { id: 6, companyName: 'Verma Industriez', state: 'Gujarat' },
    { id: 7, companyName: 'Verma Industries', state: 'Kerala' },
    { id: 8, companyName: 'Totally Different', phone: '+91 98765 43210' },
    { id: 9, companyName: 'Someone Else', website: 'sharmatraders.test' },
  ];
  const groups = findDuplicateGroups(leads);
  const g = (id) => groups.find((x) => x.records.some((r) => r.id === id));
  assert.deepEqual(g(1).records.map((r) => r.id).sort(), [1, 2, 8, 9], 'email, phone and website domain join one group');
  assert.ok(g(1).reasons.includes('same email') && g(1).reasons.includes('same phone') && g(1).reasons.includes('same website'));
  assert.equal(g(1).confidence, 'high');
  assert.equal(g(1).keepId, 1, 'fullest record is kept');
  assert.equal(g(1).fill.website.value, 'https://www.sharmatraders.test');
  assert.deepEqual(g(3).reasons, ['same GSTIN']);
  assert.equal(g(3).keepId, 4);
  assert.ok(g(5) && g(5).records.some((r) => r.id === 6) && !g(5).records.some((r) => r.id === 7), 'different state is not a fuzzy match');
  assert.equal(g(5).confidence, 'medium');
  assert.match(g(1).mergeUrl, /^\/sales\/lead-companies\/merge\?keep=1&merge=\d+$/);
  assert.ok(similarity('verma', 'verma') === 1 && similarity('abc', 'xyz') === 0);
  // dismissed groups are skipped
  assert.equal(findDuplicateGroups(leads, { dismissed: [g(3).id] }).some((x) => x.id === g(3).id), false);
});
