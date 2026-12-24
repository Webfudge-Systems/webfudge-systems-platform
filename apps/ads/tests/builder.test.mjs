import test from 'node:test'
import assert from 'node:assert/strict'
import { PLATFORMS, needsCreative } from '../lib/platforms.js'
import { STEPS, emptyAdSet, emptyCampaign, stepProblems, firstBlockedStep, toPayload, fromCampaign } from '../lib/builder.js'

const filled = () => {
  const f = emptyCampaign()
  f.accountId = 3; f.name = 'Spring'; f.budget = '500'
  f.adSets[0].ads[0] = { name: '', headline: 'Fresh', primaryText: 'Come in', description: '', callToAction: 'LEARN_MORE', destinationUrl: 'https://example.com', creativeId: 9 }
  return f
}

test('an empty form is blocked at the first step', () => {
  assert.equal(firstBlockedStep(emptyCampaign()), 'basics')
  assert.deepEqual(stepProblems('basics', emptyCampaign()).map((p) => p.field).sort(), ['accountId', 'name'])
})

test('a complete form passes every step', () => {
  const f = filled()
  for (const s of STEPS) assert.deepEqual(stepProblems(s.key, f), [], s.key)
  assert.equal(firstBlockedStep(f), null)
})

test('budget rules', () => {
  const f = filled()
  f.budget = '50'
  assert.match(stepProblems('budget', f)[0].message, /at least 100/)
  f.budget = '5000'; f.budgetType = 'lifetime'
  assert.equal(stepProblems('budget', f)[0].field, 'endDate')
  f.endDate = '2026-01-01'; f.startDate = '2026-02-01'
  assert.match(stepProblems('budget', f)[0].message, /before the start/)
})

test('ad rules', () => {
  const f = filled()
  const ad = f.adSets[0].ads[0]
  ad.headline = 'x'.repeat(41); ad.destinationUrl = 'example.com'; ad.creativeId = ''
  assert.equal(stepProblems('ads', f).length, 3)
})

test('payload is numeric and names things', () => {
  const p = toPayload(filled())
  assert.equal(p.accountId, 3)
  assert.equal(p.budget, 500)
  assert.equal(p.adSets[0].dailyBudget, 500)
  assert.equal(p.adSets[0].ads[0].name, 'Fresh')
  assert.match(p.adSets[0].name, /Spring/)
})

test('an API campaign round-trips into form state', () => {
  const f = fromCampaign({ id: 1, name: 'C', objective: 'sales', account: { id: 2 }, adSets: [{ id: 5, name: 'S', placements: ['facebook_feed'], targeting: { countries: ['IN'] } }], ads: [{ id: 7, adSet: 5, headline: 'H', creative: { id: 4 } }] })
  assert.equal(f.adSets[0].ads[0].creativeId, 4)
  assert.equal(f.accountId, 2)
  assert.equal(f.adSets[0].targeting.ageMax, 65)
})

test('Google rules: 30 character headlines, 50 minimum, adults only, Search needs no creative', () => {
  const g = PLATFORMS.google
  const f = filled()
  f.adSets = [{ ...emptyAdSet(g), ads: [{ ...f.adSets[0].ads[0], creativeId: '' }] }]
  assert.deepEqual(f.adSets[0].placements, ['google_search', 'search_partners'])
  f.budget = '49'
  assert.match(stepProblems('budget', f, g)[0].message, /at least 50/)
  assert.deepEqual(stepProblems('budget', { ...f, budget: '50' }, g), [])
  f.adSets[0].targeting.ageMin = 16
  assert.match(stepProblems('audience', f, g).map((p) => p.message).join(' '), /minimum age is 18/)
  f.adSets[0].ads[0].headline = 'x'.repeat(31)
  f.adSets[0].ads[0].primaryText = 'y'.repeat(91)
  const ads = stepProblems('ads', f, g).map((p) => p.message).join(' ')
  assert.match(ads, /30 characters/)
  assert.match(ads, /90 characters/)
  assert.doesNotMatch(ads, /creative/, 'a Search ad does not need one')
  f.adSets[0].placements = ['display_network']
  assert.match(stepProblems('ads', f, g).map((p) => p.message).join(' '), /choose a creative/)
  assert.equal(needsCreative(PLATFORMS.meta, ['facebook_feed']), true)
  assert.equal(needsCreative(g, ['google_search']), false)
})
