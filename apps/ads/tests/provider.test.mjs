import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const providers = createRequire(import.meta.url)('../../backend/src/utils/ads/providers.js')
const { getProvider, listProviders, validateMeta, validateGoogle, CAPABILITIES, MIN_DAILY_BUDGET } = providers

test('the provider is the mock unless live access is switched on', () => {
  delete process.env.ADS_TRANSPORT
  const meta = getProvider('meta')
  return meta.connect({}).then((r) => {
    assert.ok(r.accounts.length >= 2)
    assert.ok(r.accounts.every((a) => a.externalId.startsWith('act_TEST_')))
  })
})

test('live transport is refused until it exists, for both platforms', () => {
  process.env.ADS_TRANSPORT = 'live'
  try {
    assert.throws(() => getProvider('meta'), (e) => e.status === 422 && e.code === 'PROVIDER_NOT_ENABLED')
    assert.throws(() => getProvider('google'), (e) => e.status === 422 && e.code === 'PROVIDER_NOT_ENABLED')
  } finally { delete process.env.ADS_TRANSPORT }
  assert.throws(() => getProvider('tiktok'), (e) => e.status === 400 && e.code === 'UNKNOWN_PROVIDER')
})

test('provider list says what is available', () => {
  const list = listProviders()
  assert.equal(list.find((p) => p.key === 'meta')?.available, true)
  assert.equal(list.find((p) => p.key === 'google')?.available, true)
  assert.ok(list.every((p) => p.capabilities?.headlineMax > 0))
})

test('mock insights are deterministic and cover the range', async () => {
  const meta = getProvider('meta')
  const campaigns = [{ externalId: 'mock_c1', objective: 'leads', status: 'active' }]
  const a = await meta.insights({ campaigns, from: '2026-01-01', to: '2026-01-10' })
  const b = await meta.insights({ campaigns, from: '2026-01-01', to: '2026-01-10' })
  assert.deepEqual(a, b)
  const daily = a.filter((r) => !r.breakdown || r.breakdown === 'none')
  assert.equal(new Set(daily.map((r) => r.date)).size, 10)
  assert.ok(daily.every((r) => r.spend >= 0 && r.clicks <= r.impressions))
})

test('validation catches the rules Meta enforces', () => {
  const campaign = { name: 'C', objective: 'leads', budgetType: 'daily', budget: 500 }
  assert.deepEqual(validateMeta('campaign', campaign), [])
  assert.ok(validateMeta('campaign', { ...campaign, budget: MIN_DAILY_BUDGET - 1 }).some((m) => /daily budget/i.test(m)))
  assert.ok(validateMeta('campaign', { ...campaign, budgetType: 'lifetime' }).some((m) => /end date/i.test(m)))
  const adSet = { name: 'S', placements: ['facebook_feed'], targeting: { countries: ['IN'], ageMin: 18, ageMax: 40 } }
  assert.deepEqual(validateMeta('ad-set', adSet), [])
  assert.ok(validateMeta('ad-set', { ...adSet, targeting: { countries: [], ageMin: 18, ageMax: 40 } }).some((m) => /country/i.test(m)))
  const ad = { name: 'A', headline: 'Hi', primaryText: 'Text', destinationUrl: 'https://example.com', creative: 1 }
  assert.deepEqual(validateMeta('ad', ad), [])
  assert.ok(validateMeta('ad', { ...ad, headline: 'x'.repeat(41) }).some((m) => /headline/i.test(m)))
  assert.ok(validateMeta('ad', { ...ad, destinationUrl: 'example.com' }).some((m) => /http/i.test(m)))
})

test('the Google mock has its own accounts, structure and rules', async () => {
  const g = getProvider('google')
  const { accounts } = await g.connect({})
  assert.ok(accounts.every((a) => a.externalId.startsWith('gads_TEST_') && a.pageName === null))
  const s = g.structure(accounts[0])
  const adSets = s.campaigns.flatMap((c) => c.adSets)
  assert.ok(adSets.some((a) => a.placements.includes('google_search') && a.ads.every((x) => !x.creative)), 'Search ads are text only')
  assert.ok(adSets.every((a) => a.ads.every((x) => x.headline.length <= 30 && x.primaryText.length <= 90)), 'sample copy follows Google limits')
  assert.ok(validateGoogle('campaign', { name: 'x', objective: 'leads', budget: 49 }).some((m) => /at least 50/.test(m)))
  assert.deepEqual(validateGoogle('campaign', { name: 'x', objective: 'leads', budget: 50 }), [])
  assert.ok(validateGoogle('ad-set', { name: 'x', placements: ['google_search'], targeting: { countries: ['IN'], ageMin: 17, ageMax: 40 } }).some((m) => /18/.test(m)))
  const ad = { name: 'a', headline: 'Fine', primaryText: 'Fine', destinationUrl: 'https://example.com' }
  assert.deepEqual(validateGoogle('ad', ad, { placements: ['google_search'] }), [], 'a Search ad needs no creative')
  assert.ok(validateGoogle('ad', ad, { placements: ['youtube'] }).some((m) => /image or video/.test(m)))
  const rows = g.insights({ campaigns: [{ externalId: 'g1', objective: 'leads', status: 'active', budget: 500 }], from: '2026-01-01', to: '2026-01-05' })
  assert.ok(rows.some((r) => r.breakdown === 'placement' && r.breakdownValue === 'google_search'), 'network breakdown uses Google networks')
  assert.ok(rows.some((r) => r.breakdown === 'device' && r.breakdownValue === 'tablet'))
})

test('the form rules in lib/platforms.js equal the server capabilities', async () => {
  const { PLATFORMS } = await import('../lib/platforms.js')
  assert.deepEqual(PLATFORMS, CAPABILITIES)
})
