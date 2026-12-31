'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { Avatar, Button, InlineNotice, Input, ListSkeleton, Modal, Spinner } from '@webfudge/ui'
import strapiClient from '../../lib/strapiClient'
import { LoadError, plural } from '../shared'

/** What sits inside the field, next to the number. */
function Adorned({ before, after, children }) {
  return (
    <div className="relative">
      {before ? <span className="pointer-events-none absolute inset-y-0 left-3 z-10 flex items-center text-sm text-ink-2">{before}</span> : null}
      {children}
      {after ? <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-ink-2">{after}</span> : null}
    </div>
  )
}

function RateRow({ member, onSaved }) {
  const [value, setValue] = useState(member.hourlyCost ?? '')
  const [state, setState] = useState('idle') // idle | saving | saved
  const [error, setError] = useState('')
  const dirty = String(value) !== String(member.hourlyCost ?? '')

  const save = async () => {
    if (!dirty || state === 'saving') return
    const next = value === '' ? null : Number(value)
    setState('saving')
    setError('')
    try {
      await strapiClient.put(`/profitability/cost-rates/${member.userId}`, { hourlyCost: next })
      setState('saved')
      onSaved(member.userId, next)
    } catch (e) {
      setState('idle')
      setError(e?.message || 'Could not save')
    }
  }

  const about = [member.jobRole, member.role].filter(Boolean).join(' · ') || member.email
  return (
    <li className="py-3">
      <form
        className="flex items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Avatar alt={member.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink">{member.name}</p>
          <p className="truncate text-xs text-ink-2">{member.peopleRate != null && value === '' ? 'Worked out from the salary in Fudge People' : about}</p>
        </div>
        <span className="flex w-4 justify-center" aria-live="polite">
          {state === 'saving' ? <Spinner className="h-4 w-4" /> : state === 'saved' && !dirty ? <Check className="h-4 w-4 text-sage-ink" aria-label="Saved" /> : null}
        </span>
        <Adorned before="₹" after="an hour">
          <Input
            type="number"
            min={0}
            step="any"
            aria-label={`Hourly cost for ${member.name}`}
            containerClassName="w-40"
            className="pl-7 pr-16 tabular-nums"
            placeholder={member.peopleRate != null ? String(Math.round(member.peopleRate)) : 'Not set'}
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setState('idle')
            }}
            onBlur={save}
          />
        </Adorned>
      </form>
      {error ? <p className="mt-1 text-right text-xs text-rose-ink">{error}</p> : null}
    </li>
  )
}

/**
 * Cost rates & target margin (W22). Org admins only: the API refuses everyone else.
 * Hourly cost comes from the salary in Fudge People when there is one; a rate typed here wins over it.
 */
export default function CostRatesModal({ onClose, onChanged }) {
  const [data, setData] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [target, setTarget] = useState('')
  const [targetState, setTargetState] = useState('idle')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoadError('')
    try {
      const res = await strapiClient.get('/profitability/settings')
      setData(res?.data || null)
      setTarget(String(res?.data?.orgTarget ?? ''))
    } catch (e) {
      setLoadError(e?.message || 'Could not load cost rates')
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const saveTarget = async (e) => {
    e.preventDefault()
    setTargetState('saving')
    setError('')
    try {
      await strapiClient.put('/profitability/settings/target', { targetMarginPct: Number(target) })
      setData((d) => ({ ...d, orgTarget: Number(target) }))
      setTargetState('saved')
      onChanged()
    } catch (err) {
      setTargetState('idle')
      setError(err?.message || 'Could not save the target')
    }
  }

  const missing = data ? data.members.filter((m) => m.hourlyCost == null && m.peopleRate == null).length : 0

  return (
    <Modal isOpen onClose={onClose} title="Costs and target margin" description="Used to work out what each project really earns. Only admins see this." size="lg">
      {loadError ? (
        <LoadError message={loadError} onRetry={load} />
      ) : !data ? (
        <ListSkeleton rows={5} />
      ) : (
        <div className="space-y-6">
          <form onSubmit={saveTarget}>
            <h3 className="text-sm font-semibold text-ink">Target margin</h3>
            <p className="mt-0.5 text-xs text-ink-2">For projects without their own target. Admins and the project manager are told when a project falls below it.</p>
            <div className="mt-3 flex items-center gap-2">
              <Adorned after="%">
                <Input
                  type="number"
                  min={-100}
                  max={100}
                  step="0.5"
                  aria-label="Target margin"
                  containerClassName="w-28"
                  className="pr-8 tabular-nums"
                  value={target}
                  onChange={(e) => {
                    setTarget(e.target.value)
                    setTargetState('idle')
                  }}
                />
              </Adorned>
              <Button type="submit" variant="secondary" rounded="pill" loading={targetState === 'saving'} disabled={target === '' || Number(target) === data.orgTarget}>
                Save
              </Button>
              {targetState === 'saved' ? <Check className="h-4 w-4 text-sage-ink" aria-label="Saved" /> : null}
            </div>
            {error ? <InlineNotice tone="error" className="mt-3">{error}</InlineNotice> : null}
          </form>

          <section>
            <h3 className="text-sm font-semibold text-ink">What each person costs</h3>
            <p className="mt-0.5 text-xs text-ink-2">
              Salary and overheads for one hour of work. Saved as you go.
              {missing ? <span className="text-sand-ink"> {plural(missing, 'person').replace('persons', 'people')} without a rate.</span> : null}
            </p>
            <ul className="mt-1 divide-y divide-line">
              {data.members.map((m) => (
                <RateRow
                  key={m.userId}
                  member={m}
                  onSaved={(userId, hourlyCost) => {
                    setData((d) => ({ ...d, members: d.members.map((x) => (x.userId === userId ? { ...x, hourlyCost } : x)) }))
                    onChanged()
                  }}
                />
              ))}
            </ul>
          </section>
        </div>
      )}
    </Modal>
  )
}
