'use client'

import { useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import { Badge, Button, InlineNotice, Input, Select, Textarea } from '@webfudge/ui'
import strapiClient from '../../lib/strapiClient'
import DeleteModal from '../DeleteModal'
import { plural } from '../shared'
import { ErrorNotice, toError } from '../triage/shared'
import { VERSION_STATE, isEmail, parseEmails } from './updateUi'

const when = (v) => new Date(v).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

function StateLine({ version: v }) {
  const s = VERSION_STATE[v.state] || VERSION_STATE.draft
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
      <Badge size="sm" variant={s.variant}>
        {s.label}
      </Badge>
      {v.state === 'sent' && v.sentAt ? <span>{when(v.sentAt)}</span> : null}
      {v.state === 'failed' && v.error ? <span className="text-rose-ink">{v.error}</span> : null}
    </div>
  )
}

/** Sent, discarded, or not yours to send: the message as people read it. */
function ReadOnly({ version: v, note }) {
  return (
    <div className="space-y-3">
      <StateLine version={v} />
      {v.recipients.length ? <p className="break-words text-xs text-ink-2">To {v.recipients.join(', ')}</p> : null}
      <div className="rounded-ctl bg-canvas/60 p-4">
        <p className="text-sm font-semibold text-ink">{v.subject}</p>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{v.body}</p>
      </div>
      {v.deliveryNote ? <InlineNotice tone="warning">{v.deliveryNote}</InlineNotice> : null}
      {note ? <p className="text-xs text-ink-2">{note}</p> : null}
    </div>
  )
}

/** One version of an update, for the client or for the team: check, edit, send. */
export default function VersionEditor({ report, audience, channels, onChanged, onReload }) {
  const v = report.versions[audience.value]
  const saved = { subject: v.subject || '', body: v.body || '', recipients: v.recipients.join(', '), channel: v.channel }
  const savedKey = JSON.stringify(saved)
  const [d, setD] = useState(saved)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(null)
  const [confirming, setConfirming] = useState(false)

  // Only when the saved text itself changes, so sending one version keeps edits in the other.
  useEffect(() => setD(JSON.parse(savedKey)), [savedKey])

  if (['sent', 'sending', 'discarded'].includes(v.state)) return <ReadOnly version={v} />
  if (!report.canSend) return <ReadOnly version={v} note="Only the project manager, Work managers and admins can edit or send this." />

  const set = (k, value) => setD((x) => ({ ...x, [k]: value }))
  const emails = parseEmails(d.recipients)
  const wrong = emails.filter((x) => !isEmail(x))
  const written = d.subject.trim() && d.body.trim() && !wrong.length
  const usable = channels.filter((c) => c.available)

  const run = async (kind, request) => {
    setBusy(kind)
    setError(null)
    try {
      const res = await request()
      onChanged(res.data, kind, audience)
    } catch (e) {
      setError(toError(e))
      if (kind === 'send') await onReload() // the server records a failed send
    }
    setBusy('')
  }
  const edits = { subject: d.subject, body: d.body, recipients: d.recipients, channel: d.channel }

  return (
    <div className="space-y-4">
      {['failed', 'no_recipients'].includes(v.state) ? <StateLine version={v} /> : null}
      <Input
        label="Send to"
        aria-label={`Email addresses for ${audience.to}`}
        value={d.recipients}
        onChange={(e) => set('recipients', e.target.value)}
        placeholder="name@company.com, another@company.com"
        error={wrong.length ? `Check ${wrong.join(', ')}` : undefined}
      />
      {usable.length > 1 ? (
        <Select
          label="Send by"
          containerClassName="sm:w-48"
          allowEmpty={false}
          value={d.channel}
          onChange={(value) => set('channel', value)}
          options={usable.map((c) => ({ value: c.key, label: c.label }))}
        />
      ) : null}
      <Input label="Subject" aria-label="Subject" value={d.subject} onChange={(e) => set('subject', e.target.value)} maxLength={200} />
      <Textarea label="Message" aria-label="Message" rows={12} value={d.body} onChange={(e) => set('body', e.target.value)} />
      <ErrorNotice error={error} />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          rounded="pill"
          loading={busy === 'send'}
          disabled={Boolean(busy) || !written || !emails.length}
          onClick={() => run('send', () => strapiClient.post(`/status-reports/${report.id}/send`, { audience: audience.value, ...edits }))}
        >
          <Send className="mr-1.5 h-4 w-4" aria-hidden />
          {emails.length ? `Send to ${plural(emails.length, 'person').replace('persons', 'people')}` : `Send to ${audience.to}`}
        </Button>
        <Button
          variant="secondary"
          rounded="pill"
          loading={busy === 'save'}
          disabled={Boolean(busy) || !written || JSON.stringify(d) === savedKey}
          onClick={() => run('save', () => strapiClient.put(`/status-reports/${report.id}`, { [audience.value]: edits }))}
        >
          Save draft
        </Button>
        <Button variant="ghost" rounded="pill" className="ml-auto" disabled={Boolean(busy)} onClick={() => setConfirming(true)}>
          Discard
        </Button>
      </div>
      {confirming ? (
        <DeleteModal
          title="Discard this draft?"
          confirmLabel="Discard"
          request={() => strapiClient.post(`/status-reports/${report.id}/discard`, { audience: audience.value })}
          onClose={() => setConfirming(false)}
          onDeleted={(next) => {
            setConfirming(false)
            onChanged(next, 'discard', audience)
          }}
        >
          Nothing goes to {audience.to} for {report.project?.name || 'this project'} this week, and your edits are lost.
        </DeleteModal>
      ) : null}
    </div>
  )
}
