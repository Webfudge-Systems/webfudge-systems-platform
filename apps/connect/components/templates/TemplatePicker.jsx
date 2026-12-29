'use client'

import { SelectField, Input, Button } from '@webfudge/ui'
import { useEffect, useState } from 'react'
import { listTemplates, sendTemplate, extractVars } from '../../lib/templatesApi'
import Bubble from './Bubble'

/** Inbox: pick an approved template for this conversation's channel, fill any variable the mapping cannot, send (works outside the 24h window). */
export default function TemplatePicker({ conv }) {
  const [items, setItems] = useState([])
  const [pick, setPick] = useState('')
  const [vals, setVals] = useState({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const channelId = conv?.channel?.id ?? conv?.channelId
  useEffect(() => {
    listTemplates({ status: 'approved', ...(channelId ? { channelId } : {}) }).then(setItems).catch(() => setItems([]))
  }, [channelId])
  const tpl = items.find((t) => String(t.id) === pick)
  const vars = tpl ? extractVars(tpl.body) : []
  const ask = vars.filter((n) => !tpl.variableMapping?.[String(n)])
  const missing = ask.some((n) => !String(vals[n] || '').trim())

  async function send() {
    setBusy(true); setErr('')
    try { await sendTemplate(tpl.id, conv.id, vals); setPick(''); setVals({}) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  if (!items.length) return <p className="text-xs">No approved templates yet. A manager can create one under Templates.</p>
  return (
    <div className="space-y-2" data-testid="template-picker">
      <SelectField aria-label="Approved template" value={pick} onChange={(e) => { setPick(e.target.value); setVals({}) }}>
        <option value="">Choose an approved template…</option>
        {items.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.language})</option>)}
      </SelectField>
      {tpl && (
        <>
          {ask.map((n) => (
            <Input key={n} aria-label={`Value for {{${n}}}`} placeholder={`Value for {{${n}}}`} value={vals[n] || ''} onChange={(e) => setVals({ ...vals, [n]: e.target.value })} />
          ))}
          <Bubble tpl={tpl} values={vars.map((n) => vals[n] || (tpl.examples?.body || [])[n - 1] || '')} />
          <Button loading={Boolean(busy)} onClick={send} disabled={busy || missing} rounded="pill" size="sm">{busy ? 'Sending…' : 'Send template'}</Button>
        </>
      )}
      {err && <p role="alert" className="text-rose-ink">{err}</p>}
    </div>
  )
}
