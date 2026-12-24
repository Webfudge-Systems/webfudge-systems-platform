import { PLATFORMS, needsCreative } from './platforms.js'

/** The guided campaign form. Pure functions, so the rules can be tested without a browser. */
export const STEPS = [
  { key: 'basics', label: 'Basics' },
  { key: 'budget', label: 'Budget' },
  { key: 'audience', label: 'Audience' },
  { key: 'ads', label: 'Ads' },
  { key: 'review', label: 'Review' },
]

export const emptyAd = () => ({ name: '', headline: '', primaryText: '', description: '', callToAction: 'LEARN_MORE', destinationUrl: '', creativeId: '' })
export const emptyAdSet = (caps = PLATFORMS.meta) => ({
  name: '',
  dailyBudget: '',
  audienceId: '',
  placements: [...caps.defaultPlacements],
  targeting: { countries: ['IN'], ageMin: 18, ageMax: 55, genders: 'all' },
  ads: [emptyAd()],
})
export const emptyCampaign = () => ({ accountId: '', name: '', objective: 'leads', budgetType: 'daily', budget: '', startDate: '', endDate: '', notes: '', adSets: [emptyAdSet()] })

/** Turns a campaign from the API (with ad sets and ads) into form state. */
export function fromCampaign(c) {
  return {
    id: c.id,
    accountId: c.account?.id ?? '',
    name: c.name || '',
    objective: c.objective || 'leads',
    budgetType: c.budgetType || 'daily',
    budget: c.budget ?? '',
    startDate: c.startDate || '',
    endDate: c.endDate || '',
    notes: c.notes || '',
    status: c.status,
    adSets: (c.adSets || []).map((s) => ({
      id: s.id,
      name: s.name || '',
      dailyBudget: s.dailyBudget ?? '',
      audienceId: s.audience?.id ?? '',
      placements: s.placements || [],
      targeting: { countries: [], ageMin: 18, ageMax: 65, genders: 'all', ...(s.targeting || {}) },
      ads: (c.ads || []).filter((a) => a.adSet === s.id).map((a) => ({
        id: a.id, name: a.name || '', headline: a.headline || '', primaryText: a.primaryText || '', description: a.description || '',
        callToAction: a.callToAction || 'LEARN_MORE', destinationUrl: a.destinationUrl || '', creativeId: a.creative?.id ?? '',
      })),
    })),
  }
}

/** Problems with one step. Returns [{ field, message }]. Mirrors what the platform rules check when publishing. */
export function stepProblems(step, f, caps = PLATFORMS.meta) {
  const out = []
  const add = (field, message) => out.push({ field, message })
  if (step === 'basics') {
    if (!f.accountId) add('accountId', 'Choose an ad account.')
    if (!String(f.name).trim()) add('name', 'Give the campaign a name.')
    if (!f.objective) add('objective', 'Choose what you want from this campaign.')
  }
  if (step === 'budget') {
    const b = Number(f.budget)
    if (!f.budget || Number.isNaN(b) || b <= 0) add('budget', 'Set a budget greater than zero.')
    else if (f.budgetType === 'daily' && b < caps.minDailyBudget) add('budget', `The daily budget must be at least ${caps.minDailyBudget}.`)
    if (f.endDate && f.startDate && f.endDate < f.startDate) add('endDate', 'The end date is before the start date.')
    if (f.budgetType === 'lifetime' && !f.endDate) add('endDate', 'A lifetime budget needs an end date.')
  }
  if (step === 'audience') {
    if (!f.adSets.length) add('adSets', 'Add at least one ad set.')
    f.adSets.forEach((s, i) => {
      if (!s.targeting.countries?.length) add(`adSets.${i}.countries`, `Ad set ${i + 1}: pick at least one country.`)
      if (Number(s.targeting.ageMin) > Number(s.targeting.ageMax)) add(`adSets.${i}.age`, `Ad set ${i + 1}: the minimum age is above the maximum.`)
      if (Number(s.targeting.ageMin) < caps.minAge) add(`adSets.${i}.age`, `Ad set ${i + 1}: the minimum age is ${caps.minAge}.`)
      if (!s.placements?.length) add(`adSets.${i}.placements`, `Ad set ${i + 1}: pick at least one ${caps.placementWord}.`)
    })
  }
  if (step === 'ads') {
    f.adSets.forEach((s, i) => {
      if (!s.ads.length) add(`adSets.${i}.ads`, `Ad set ${i + 1} needs at least one ad.`)
      s.ads.forEach((a, j) => {
        const where = `Ad set ${i + 1}, ad ${j + 1}`
        if (!String(a.headline).trim()) add(`adSets.${i}.ads.${j}.headline`, `${where}: add a headline.`)
        else if (a.headline.length > caps.headlineMax) add(`adSets.${i}.ads.${j}.headline`, `${where}: keep the headline to ${caps.headlineMax} characters.`)
        if (!String(a.primaryText).trim()) add(`adSets.${i}.ads.${j}.primaryText`, `${where}: add the ${caps.textLabel.toLowerCase()}.`)
        else if (a.primaryText.length > caps.textMax) add(`adSets.${i}.ads.${j}.primaryText`, `${where}: keep the ${caps.textLabel.toLowerCase()} to ${caps.textMax} characters.`)
        if (!/^https?:\/\//i.test(String(a.destinationUrl).trim())) add(`adSets.${i}.ads.${j}.destinationUrl`, `${where}: the link must start with http.`)
        if (!a.creativeId && needsCreative(caps, s.placements)) add(`adSets.${i}.ads.${j}.creativeId`, `${where}: choose a creative.`)
      })
    })
  }
  return out
}

export const firstBlockedStep = (f, caps) => STEPS.slice(0, 4).find((s) => stepProblems(s.key, f, caps).length)?.key || null

/** The body the API wants for POST/PUT /ads/campaigns. */
export function toPayload(f) {
  const set = (s, i) => ({
    ...(s.id ? { id: s.id } : {}),
    name: s.name || `${f.name}: ad set ${i + 1}`,
    dailyBudget: s.dailyBudget === '' ? Number(f.budgetType === 'daily' ? f.budget : 0) || null : Number(s.dailyBudget),
    audienceId: s.audienceId || null,
    placements: s.placements,
    targeting: { ...s.targeting, ageMin: Number(s.targeting.ageMin), ageMax: Number(s.targeting.ageMax) },
    ads: s.ads.map((a, j) => ({ ...(a.id ? { id: a.id } : {}), ...a, name: a.name || a.headline || `Ad ${j + 1}`, creativeId: a.creativeId || null })),
  })
  return {
    accountId: Number(f.accountId),
    name: f.name.trim(),
    objective: f.objective,
    budgetType: f.budgetType,
    budget: Number(f.budget),
    startDate: f.startDate || null,
    endDate: f.endDate || null,
    notes: f.notes || null,
    adSets: f.adSets.map(set),
  }
}
