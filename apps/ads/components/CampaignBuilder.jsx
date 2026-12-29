'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Card, Checkbox, EmptyState, Input, SegmentedControl, SelectField, TabsWithActions, Textarea } from '@webfudge/ui'
import { Plus, Trash2 } from 'lucide-react'
import { AccessNote, Field, Notice, Page, TestModeNotice } from './shared'
import { API_BASE, adsApi } from '../lib/api'
import { resolveMediaUrl } from '@webfudge/utils'
import { useLoad } from '../lib/useLoad'
import { useAdsRole } from '../lib/useAdsRole'
import { STEPS, emptyAd, emptyAdSet, emptyCampaign, fromCampaign, stepProblems, toPayload } from '../lib/builder.js'
import { COUNTRIES, OBJECTIVES } from '../lib/constants'
import { isTextOnly, needsCreative, platformOf } from '../lib/platforms.js'
import { money } from '../lib/format'

/** Guided create / edit form: Basics, Budget, Audience, Ads, Review. Saves a draft at any step; publishing checks every rule first. */
export default function CampaignBuilder({ id }) {
  const router = useRouter()
  const { can } = useAdsRole()
  const accounts = useLoad(() => adsApi.accounts.list().then((r) => r.data.filter((a) => a.status === 'connected')), [])
  const creatives = useLoad(() => adsApi.creatives.list({ pageSize: 200 }).then((r) => r.data), [])
  const audiences = useLoad(() => adsApi.audiences.list({ pageSize: 200 }).then((r) => r.data), [])
  const existing = useLoad(() => (id ? adsApi.campaigns.get(id).then((r) => r.data) : Promise.resolve(null)), [id])

  const [f, setF] = useState(emptyCampaign())
  const [step, setStep] = useState('basics')
  const [shown, setShown] = useState(false) // show problems after the first "Next" on a step
  const [err, setErr] = useState('')
  const [issues, setIssues] = useState([])
  const [busy, setBusy] = useState('')

  useEffect(() => { if (existing.data) setF(fromCampaign(existing.data)) }, [existing.data])
  useEffect(() => { if (!id && accounts.data?.length === 1 && !f.accountId) setF((x) => ({ ...x, accountId: accounts.data[0].id })) }, [accounts.data, id, f.accountId])

  const idx = STEPS.findIndex((s) => s.key === step)
  const account = accounts.data?.find((a) => String(a.id) === String(f.accountId))
  const caps = platformOf(account?.provider)
  const problems = useMemo(() => stepProblems(step, f, caps), [step, f, caps])
  const currency = account?.currency || 'INR'
  const set = (patch) => setF((x) => ({ ...x, ...patch }))
  // A different platform has different networks, so a new campaign starts from that platform's defaults.
  const chooseAccount = (value) => {
    const next = platformOf(accounts.data?.find((a) => String(a.id) === String(value))?.provider)
    setF((x) => ({ ...x, accountId: value, adSets: next === caps || id ? x.adSets : x.adSets.map((s) => ({ ...s, placements: [...next.defaultPlacements], targeting: { ...s.targeting, ageMin: Math.max(Number(s.targeting.ageMin) || 0, next.minAge) } })) }))
  }
  const setSet = (i, patch) => setF((x) => ({ ...x, adSets: x.adSets.map((s, j) => (j === i ? { ...s, ...patch } : s)) }))
  const setAd = (i, j, patch) => setF((x) => ({ ...x, adSets: x.adSets.map((s, a) => (a === i ? { ...s, ads: s.ads.map((ad, b) => (b === j ? { ...ad, ...patch } : ad)) } : s)) }))
  const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const err1 = (field) => (shown ? problems.find((p) => p.field === field)?.message : undefined)

  if (!can('campaigns.edit')) return <AccessNote title="Campaign builder">Managers and admins can build campaigns.</AccessNote>
  if (id && existing.loading && !existing.data) return <Page title="Edit campaign" showBack><Notice>Loading the campaign…</Notice></Page>
  if (id && existing.data && ['archived', 'completed'].includes(existing.data.status)) return <Page title="Edit campaign" showBack><Notice tone="warning">A finished campaign cannot be edited.</Notice></Page>

  const next = () => {
    if (problems.length) { setShown(true); return }
    setShown(false); setStep(STEPS[idx + 1].key)
  }
  const back = () => { setShown(false); setStep(STEPS[idx - 1].key) }

  async function save(publish) {
    setBusy(publish ? 'publish' : 'save'); setErr(''); setIssues([])
    try {
      const body = toPayload(f)
      const saved = (id ? await adsApi.campaigns.update(id, body) : await adsApi.campaigns.create(body)).data
      if (publish) {
        try { await adsApi.campaigns.publish(saved.id) } catch (e) {
          if (e.details?.issues) { setIssues(e.details.issues); setErr(e.message); if (!id) router.replace(`/campaigns/${saved.id}/edit`); setBusy(''); return }
          throw e
        }
      }
      router.push(`/campaigns/${saved.id}`)
    } catch (e) { setErr(e.message); setBusy('') }
  }

  return (
    <Page
      breadcrumb={[{ label: 'Campaigns', href: '/campaigns' }, { label: id ? 'Edit' : 'New campaign' }]}
      showBack
      title={id ? 'Edit campaign' : 'New campaign'}
      subtitle="Five short steps. You can save a draft at any point."
    >
      <TestModeNotice />
      <TabsWithActions variant="pill" tabs={STEPS.map((s, i) => ({ key: s.key, label: `${i + 1}. ${s.label}` }))} activeTab={step} onTabChange={(k) => { const t = STEPS.findIndex((s) => s.key === k); if (t <= idx || !stepProblems(step, f, caps).length) { setShown(false); setStep(k) } else setShown(true) }} />
      <Notice tone="error">{err}</Notice>
      {issues.length > 0 && (
        <Notice tone="error"><ul className="list-disc pl-5">{issues.map((i, n) => <li key={n}>{i.where}: {i.message}</li>)}</ul></Notice>
      )}

      {step === 'basics' && (
        <Card title="What is this campaign for?" subtitle="Pick the ad account and the result you want.">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Ad account">
              <SelectField value={f.accountId} onChange={(e) => chooseAccount(e.target.value)} disabled={Boolean(id)} error={err1('accountId')}>
                <option value="">Choose…</option>
                {(accounts.data || []).map((a) => <option key={a.id} value={a.id}>{a.name} · {platformOf(a.provider).brand}</option>)}
              </SelectField>
            </Field>
            <Input label="Campaign name" required value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Diwali offer: leads" error={err1('name')} />
          </div>
          <p className="mb-2 mt-6 text-xs font-medium text-ink-2">Objective</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {OBJECTIVES.map((o) => (
              <Card key={o.value} hoverable onClick={() => set({ objective: o.value })} className={f.objective === o.value ? 'ring-2 ring-accent' : ''} aria-pressed={f.objective === o.value} data-testid={`objective-${o.value}`}>
                <p className="text-sm font-semibold text-ink">{o.label}</p>
                <p className="mt-1 text-xs text-ink-2">{o.help}</p>
              </Card>
            ))}
          </div>
        </Card>
      )}

      {step === 'budget' && (
        <Card title="Budget and schedule" subtitle={`${caps.brand} spreads the budget for you. Nothing is spent in test mode.`}>
          <div className="grid gap-4 md:grid-cols-4">
            <Field label="Budget type">
              <SegmentedControl aria-label="Budget type" value={f.budgetType} onChange={(v) => set({ budgetType: v })} options={[{ value: 'daily', label: 'Daily' }, { value: 'lifetime', label: 'Lifetime' }]} />
            </Field>
            <Input label={`${f.budgetType === 'daily' ? 'Daily' : 'Total'} budget (${currency})`} type="number" min="0" required value={f.budget} onChange={(e) => set({ budget: e.target.value })} error={err1('budget')} placeholder={String(caps.minDailyBudget * 5)} />
            <Input label="Start date" type="date" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} />
            <Input label="End date" type="date" value={f.endDate} onChange={(e) => set({ endDate: e.target.value })} error={err1('endDate')} />
          </div>
          <p className="mt-2 text-xs text-ink-2">The smallest daily budget is {caps.minDailyBudget} {currency}. Leave the start date empty to start as soon as you publish.</p>
          <div className="mt-4"><Textarea label="Notes for your team (optional)" value={f.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} /></div>
        </Card>
      )}

      {step === 'audience' && (
        <div className="space-y-4">
          {f.adSets.map((s, i) => (
            <Card key={s.id || i} title={`Ad set ${i + 1}`} subtitle="Who sees the ads, and where." actions={f.adSets.length > 1 ? <Button variant="ghost" size="sm" rounded="pill" onClick={() => setF((x) => ({ ...x, adSets: x.adSets.filter((_, j) => j !== i) }))}><Trash2 className="mr-1.5 h-4 w-4" />Remove</Button> : null}>
              <div className="grid gap-4 md:grid-cols-3">
                <Input label="Name" value={s.name} onChange={(e) => setSet(i, { name: e.target.value })} placeholder={`${f.name || 'Campaign'}: broad`} />
                <Field label="Saved audience (optional)">
                  <SelectField value={s.audienceId} onChange={(e) => setSet(i, { audienceId: e.target.value })}>
                    <option value="">No saved audience (use the targeting below)</option>
                    {(audiences.data || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </SelectField>
                </Field>
                <Input label="Daily budget for this ad set (optional)" type="number" min="0" value={s.dailyBudget} onChange={(e) => setSet(i, { dailyBudget: e.target.value })} />
              </div>
              <div className="mt-5 grid gap-5 lg:grid-cols-3">
                <div>
                  <p className="mb-2 text-xs font-medium text-ink-2">Countries</p>
                  <div className="space-y-1.5">{COUNTRIES.map(([v, l]) => <div key={v}><Checkbox label={l} checked={s.targeting.countries.includes(v)} onChange={() => setSet(i, { targeting: { ...s.targeting, countries: toggle(s.targeting.countries, v) } })} /></div>)}</div>
                  {err1(`adSets.${i}.countries`) && <p className="mt-1 text-xs text-rose-ink">{err1(`adSets.${i}.countries`)}</p>}
                </div>
                <div>
                  <p className="mb-2 text-xs font-medium text-ink-2">{caps.placementWord === 'network' ? 'Networks' : 'Placements'}</p>
                  <div className="space-y-1.5">{caps.placements.map(([v, l]) => <div key={v}><Checkbox label={l} checked={s.placements.includes(v)} onChange={() => setSet(i, { placements: toggle(s.placements, v) })} /></div>)}</div>
                  {err1(`adSets.${i}.placements`) && <p className="mt-1 text-xs text-rose-ink">{err1(`adSets.${i}.placements`)}</p>}
                </div>
                <div className="grid content-start gap-3">
                  <div className="grid grid-cols-2 gap-3">
                    <Input label="Age from" type="number" min={caps.minAge} max="65" value={s.targeting.ageMin} onChange={(e) => setSet(i, { targeting: { ...s.targeting, ageMin: e.target.value } })} />
                    <Input label="Age to" type="number" min={caps.minAge} max="65" value={s.targeting.ageMax} onChange={(e) => setSet(i, { targeting: { ...s.targeting, ageMax: e.target.value } })} error={err1(`adSets.${i}.age`)} />
                  </div>
                  <Field label="Gender">
                    <SelectField value={s.targeting.genders} onChange={(e) => setSet(i, { targeting: { ...s.targeting, genders: e.target.value } })}>
                      <option value="all">Everyone</option><option value="female">Women</option><option value="male">Men</option>
                    </SelectField>
                  </Field>
                </div>
              </div>
            </Card>
          ))}
          <Button variant="secondary" rounded="pill" onClick={() => setF((x) => ({ ...x, adSets: [...x.adSets, emptyAdSet()] }))}><Plus className="mr-2 h-4 w-4" />Add an ad set</Button>
        </div>
      )}

      {step === 'ads' && (
        <div className="space-y-4">
          {f.adSets.map((s, i) => (
            <Card key={s.id || i} title={`Ad set ${i + 1}${s.name ? `: ${s.name}` : ''}`} subtitle="Pick a creative and write the copy.">
              <div className="space-y-6">
                {s.ads.map((a, j) => (
                  <div key={a.id || j} className="grid gap-5 lg:grid-cols-3">
                    <div className="space-y-3 lg:col-span-2">
                      <div className="flex items-center justify-between"><p className="text-sm font-semibold text-ink">Ad {j + 1}</p>{s.ads.length > 1 && <Button variant="ghost" size="sm" rounded="pill" onClick={() => setSet(i, { ads: s.ads.filter((_, b) => b !== j) })}>Remove</Button>}</div>
                      <Field label={needsCreative(caps, s.placements) ? 'Creative' : 'Creative (optional for Search ads)'} hint={err1(`adSets.${i}.ads.${j}.creativeId`)}>
                        {(creatives.data || []).length === 0 ? (
                          <EmptyState title="Your library is empty" description="Add a creative first, then come back." action={<Button as="a" href="/creatives" variant="secondary" rounded="pill">Open creatives</Button>} />
                        ) : (
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            {creatives.data.map((c) => (
                              <Card key={c.id} padding={false} hoverable onClick={() => setAd(i, j, { creativeId: c.id })} className={`overflow-hidden ${String(a.creativeId) === String(c.id) ? 'ring-2 ring-accent' : ''}`} aria-pressed={String(a.creativeId) === String(c.id)}>
                                <div className="aspect-square bg-canvas">{c.thumbnailUrl ? <img src={resolveMediaUrl(c.thumbnailUrl, API_BASE)} alt={c.name} className="h-full w-full object-cover" /> : null}</div>
                                <p className="truncate px-3 py-2 text-xs font-medium text-ink">{c.name}</p>
                              </Card>
                            ))}
                          </div>
                        )}
                      </Field>
                      <Input label={`Headline (${a.headline.length}/${caps.headlineMax})`} value={a.headline} onChange={(e) => setAd(i, j, { headline: e.target.value })} error={err1(`adSets.${i}.ads.${j}.headline`)} />
                      <Textarea label={`${caps.textLabel} (${a.primaryText.length}/${caps.textMax})`} value={a.primaryText} onChange={(e) => setAd(i, j, { primaryText: e.target.value })} rows={3} error={err1(`adSets.${i}.ads.${j}.primaryText`)} />
                      <div className="grid gap-3 md:grid-cols-2">
                        <Input label="Where people go (link)" value={a.destinationUrl} onChange={(e) => setAd(i, j, { destinationUrl: e.target.value })} placeholder="https://" error={err1(`adSets.${i}.ads.${j}.destinationUrl`)} />
                        <Field label="Button"><SelectField value={a.callToAction} onChange={(e) => setAd(i, j, { callToAction: e.target.value })}>{caps.ctas.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</SelectField></Field>
                      </div>
                    </div>
                    <AdPreview caps={caps} placements={s.placements} ad={a} creative={(creatives.data || []).find((c) => String(c.id) === String(a.creativeId))} page={account?.pageName || account?.name} />
                  </div>
                ))}
                <Button variant="secondary" rounded="pill" onClick={() => setSet(i, { ads: [...s.ads, emptyAd()] })}><Plus className="mr-2 h-4 w-4" />Add an ad</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {step === 'review' && (
        <Card title="Review" subtitle="Publishing checks every rule. You can still edit after.">
          <dl className="grid gap-x-8 gap-y-3 text-sm md:grid-cols-2">
            <Row k="Name" v={f.name} /><Row k="Objective" v={OBJECTIVES.find((o) => o.value === f.objective)?.label} />
            <Row k="Ad account" v={account ? `${account.name} (${caps.brand})` : null} />
            <Row k="Budget" v={`${money(f.budget, currency)} ${f.budgetType === 'daily' ? 'a day' : 'in total'}`} />
            <Row k="Schedule" v={`${f.startDate || 'Starts when published'}${f.endDate ? ` to ${f.endDate}` : ', no end date'}`} />
            <Row k="Ad sets and ads" v={`${f.adSets.length} ad set${f.adSets.length === 1 ? '' : 's'}, ${f.adSets.reduce((n, s) => n + s.ads.length, 0)} ad${f.adSets.reduce((n, s) => n + s.ads.length, 0) === 1 ? '' : 's'}`} />
          </dl>
        </Card>
      )}

      {shown && problems.some(noInlineField) && <Notice tone="warning"><ul className="list-disc pl-5">{problems.filter(noInlineField).map((p) => <li key={p.field}>{p.message}</li>)}</ul></Notice>}

      <div className="flex flex-wrap items-center gap-2">
        {idx > 0 && <Button variant="secondary" rounded="pill" onClick={back}>Back</Button>}
        {step !== 'review' ? <Button rounded="pill" onClick={next}>Next</Button> : null}
        <Button loading={busy === 'save'} variant={step === 'review' ? 'secondary' : 'ghost'} rounded="pill" disabled={Boolean(busy) || !f.name.trim() || !f.accountId} onClick={() => save(false)}>{busy === 'save' ? 'Saving…' : 'Save draft'}</Button>
        {step === 'review' && <Button loading={busy === 'publish'} rounded="pill" disabled={Boolean(busy)} onClick={() => save(true)}>{busy === 'publish' ? 'Publishing…' : 'Publish campaign'}</Button>}
      </div>
    </Page>
  )
}

// Every other problem is shown under its own field; these have no field on screen.
const noInlineField = (p) => p.field === 'objective' || p.field === 'adSets' || /\.ads$/.test(p.field)

const Row = ({ k, v }) => (
  <div className="flex justify-between gap-4 border-b border-line pb-2"><dt className="text-ink-2">{k}</dt><dd className="text-right font-medium text-ink">{v || '–'}</dd></div>
)

/** A simple preview, so the copy and creative can be judged together. Search ads show as a search result, the rest as a feed ad. */
function AdPreview({ ad, creative, page, caps, placements }) {
  const cta = caps.ctas.find(([v]) => v === ad.callToAction)?.[1]
  if (isTextOnly(caps, placements)) {
    let host = 'example.com'
    try { host = new URL(ad.destinationUrl).host } catch { /* keep the sample */ }
    return (
      <div className="rounded-card bg-canvas p-4" aria-label="Ad preview">
        <p className="mb-2 text-xs font-medium text-ink-3">Preview</p>
        <div className="rounded-ctl bg-white px-3 py-3">
          <p className="text-xs text-ink-2"><span className="font-semibold text-ink">Sponsored</span> · {host}</p>
          <p className="mt-1 line-clamp-2 text-sm font-semibold text-ink">{ad.headline || 'Headline'}</p>
          <p className="mt-1 line-clamp-3 text-xs text-ink-2">{ad.primaryText || 'Your description appears here.'}</p>
        </div>
      </div>
    )
  }
  return (
    <div className="rounded-card bg-canvas p-4" aria-label="Ad preview">
      <p className="mb-2 text-xs font-medium text-ink-3">Preview</p>
      <div className="overflow-hidden rounded-ctl bg-white">
        <div className="px-3 py-2.5 text-xs"><span className="font-semibold text-ink">{page || 'Your Page'}</span><span className="ml-2 text-ink-3">Sponsored</span></div>
        <p className="line-clamp-3 px-3 pb-2 text-xs text-ink">{ad.primaryText || 'Your text appears here.'}</p>
        <div className="aspect-square bg-canvas-2">{creative?.thumbnailUrl ? <img src={resolveMediaUrl(creative.thumbnailUrl, API_BASE)} alt="" className="h-full w-full object-cover" /> : null}</div>
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          <p className="min-w-0 truncate text-xs font-semibold text-ink">{ad.headline || 'Headline'}</p>
          <span className="shrink-0 rounded-pill bg-canvas px-3 py-1 text-[11px] font-medium text-ink">{cta}</span>
        </div>
      </div>
    </div>
  )
}
