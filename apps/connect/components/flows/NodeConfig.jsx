'use client'

import { Plus, Trash2 } from 'lucide-react'
import { Button, Checkbox, FlowField as F, FlowPanel, InlineNotice, Input, InsertField, SegmentedControl, Select } from '@webfudge/ui'
import { NODE_META, TRIGGERS, uid, variablesOf } from './nodeMeta'

const opts = (rows) => rows.map(([value, label]) => ({ value, label: label || value }))
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const OPS = opts([['eq', 'is'], ['neq', 'is not'], ['contains', 'contains'], ['gt', 'is more than'], ['gte', 'is at least'], ['lt', 'is less than'], ['lte', 'is at most'], ['exists', 'is filled in'], ['empty', 'is empty']])
const ANSWERS = opts([['text', 'Any text'], ['number', 'A number'], ['phone', 'A phone number'], ['email', 'An email address'], ['choice', 'One of these choices']])
const RECORDS = opts([['contact', 'Contact'], ['lead', 'Lead (once it exists)'], ['deal', 'Deal (once it exists)']])
const CONTACT = opts([['firstName', 'First name'], ['lastName', 'Last name'], ['email', 'Email'], ['phone', 'Phone'], ['companyName', 'Company'], ['city', 'City']])
const words = (k) => (k === 'fullName' ? 'Full name' : String(k).replace(/([A-Z])/g, ' $1').replace(/^./, (x) => x.toUpperCase()))
const wordOnly = (v) => v.replace(/\W/g, '')
const list = (v) => v.split(',').map((x) => x.trimStart()).filter((x, i, a) => x || i === a.length - 1)

function Remove({ label, onClick }) {
  return <Button variant="ghost" size="sm" className="h-8 w-8 shrink-0 !p-0" aria-label={label} title={label} onClick={onClick}><Trash2 className="h-3.5 w-3.5" /></Button>
}
const Add = ({ children, onClick }) => <Button variant="ghost" size="sm" onClick={onClick}><Plus className="mr-1.5 h-3.5 w-3.5" /> {children}</Button>

/** What starts the flow. Shown when the first card is selected. */
export function TriggerConfig({ flow, onChange, onClose }) {
  const cfg = flow.triggerConfig || {}
  const hours = { enabled: true, timezone: 'Asia/Kolkata', days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00', ...(cfg.hours || {}) }
  const setCfg = (patch) => onChange({ triggerConfig: { ...cfg, ...patch } })
  const setHours = (patch) => setCfg({ hours: { ...hours, ...patch } })
  return (
    <FlowPanel icon={NODE_META.start.icon} tint="accent" title="Start" subtitle={NODE_META.start.hint} onClose={onClose}>
      <div className="fudge-fade space-y-5">
        <F label="Starts when">
          <Select value={flow.triggerType} options={TRIGGERS} allowEmpty={false} searchable={false} onChange={(v) => onChange({ triggerType: v, triggerConfig: {} })} />
        </F>
        {flow.triggerType === 'keyword' ? (
          <>
            <F label="Keywords" help="Separate them with commas.">
              <Input aria-label="Keywords" placeholder="price, demo, book" value={(cfg.keywords || []).join(', ')} onChange={(e) => setCfg({ keywords: list(e.target.value) })} />
            </F>
            <F label="The message">
              <SegmentedControl aria-label="How keywords match" value={cfg.match || 'contains'} onChange={(match) => setCfg({ match })} options={opts([['contains', 'Has the word'], ['exact', 'Is only the word']])} />
            </F>
          </>
        ) : null}
        {flow.triggerType === 'first_message' ? <p className="text-sm leading-relaxed text-ink-2">Runs once for each new contact. Flows that start on a keyword go first.</p> : null}
        {flow.triggerType === 'outside_hours' ? (
          <>
            <Checkbox label="Use the website chat hours" checked={!cfg.hours} onChange={(on) => setCfg({ hours: on ? undefined : hours })} />
            {cfg.hours ? (
              <>
                <F label="Open on">
                  <div className="flex flex-wrap gap-1.5">
                    {DAYS.map((d, i) => {
                      const on = hours.days.includes(i)
                      return <Button key={d} variant={on ? 'primary' : 'secondary'} size="sm" rounded="pill" aria-pressed={on} onClick={() => setHours({ days: on ? hours.days.filter((x) => x !== i) : [...hours.days, i] })}>{d}</Button>
                    })}
                  </div>
                </F>
                <div className="grid grid-cols-2 gap-2">
                  <Input type="time" label="From" value={hours.start} onChange={(e) => setHours({ start: e.target.value })} />
                  <Input type="time" label="To" value={hours.end} onChange={(e) => setHours({ end: e.target.value })} />
                </div>
                <Input label="Time zone" value={hours.timezone} onChange={(e) => setHours({ timezone: e.target.value })} />
              </>
            ) : null}
          </>
        ) : null}
      </div>
    </FlowPanel>
  )
}

function Choices({ c, set }) {
  const options = c.options || []
  return (
    <F label="Choices">
      <div className="space-y-2">
        {options.map((o, i) => (
          <div key={o.id} className="flex items-center gap-1.5">
            <Input containerClassName="min-w-0 flex-1" maxLength={24} value={o.title} aria-label={`Choice ${i + 1}`} onChange={(e) => set({ options: options.map((x) => (x.id === o.id ? { ...x, title: e.target.value } : x)) })} />
            {options.length > 1 ? <Remove label="Remove choice" onClick={() => set({ options: options.filter((x) => x.id !== o.id) })} /> : null}
          </div>
        ))}
        {options.length < 10 ? <Add onClick={() => set({ options: [...options, { id: uid('o'), title: `Option ${options.length + 1}` }] })}>Add a choice</Add> : null}
      </div>
    </F>
  )
}

const BLANK_RULE = { kind: 'var', name: '', op: 'eq', value: '' }

function Rule({ rule: r, answers, onChange, onRemove }) {
  const upd = (patch) => onChange({ ...r, ...patch })
  const what = r.kind === 'hours' ? 'hours' : r.kind === 'contact' ? `contact.${r.field || ''}` : r.name || ''
  const known = [
    ...answers.map((v) => ({ value: v, label: `Answer: ${v}` })),
    ...CONTACT.map((f) => ({ value: `contact.${f.value}`, label: `Contact: ${f.label.toLowerCase()}` })),
    { value: 'hours', label: 'Your business hours' },
  ]
  const options = what && what !== 'contact.' && !known.some((k) => k.value === what) ? [{ value: what, label: what }, ...known] : known
  const pick = (v) => {
    if (v === 'hours') onChange({ kind: 'hours', is: 'open' })
    else if (v.startsWith('contact.')) onChange({ kind: 'contact', field: v.slice(8), op: r.op || 'eq', value: r.value ?? '' })
    else onChange({ kind: 'var', name: v, op: r.op || 'eq', value: r.value ?? '' })
  }
  return (
    <div className="space-y-2 rounded-ctl bg-white p-2.5">
      <div className="flex items-center gap-1.5">
        <div className="min-w-0 flex-1"><Select value={what} placeholder="Choose what to check" allowEmpty={false} options={options} onChange={pick} /></div>
        {onRemove ? <Remove label="Remove check" onClick={onRemove} /> : null}
      </div>
      {r.kind === 'hours' ? (
        <Select value={r.is || 'open'} allowEmpty={false} searchable={false} options={opts([['open', 'We are open'], ['closed', 'We are closed']])} onChange={(is) => upd({ is })} />
      ) : (
        <>
          <Select value={r.op || 'eq'} allowEmpty={false} searchable={false} options={OPS} onChange={(op) => upd({ op })} />
          {['exists', 'empty'].includes(r.op) ? null : <Input aria-label="Value" placeholder="Value" value={r.value ?? ''} onChange={(e) => upd({ value: e.target.value })} />}
        </>
      )}
    </div>
  )
}

function Branches({ c, set, answers }) {
  const branches = c.branches || []
  const upd = (i, patch) => set({ branches: branches.map((b, j) => (j === i ? { ...b, ...patch } : b)) })
  return (
    <div className="space-y-3">
      {branches.map((b, i) => {
        const rules = b.rules || []
        return (
          <div key={b.id} className="space-y-2 rounded-ctl bg-canvas p-3">
            <div className="flex items-center gap-1.5">
              <Input containerClassName="min-w-0 flex-1" value={b.label} aria-label="Path name" placeholder="Path name" onChange={(e) => upd(i, { label: e.target.value })} />
              {branches.length > 1 ? <Remove label="Remove path" onClick={() => set({ branches: branches.filter((_, j) => j !== i) })} /> : null}
            </div>
            {rules.length > 1 ? <SegmentedControl aria-label="How the checks combine" value={b.match || 'all'} onChange={(match) => upd(i, { match })} options={opts([['all', 'All are true'], ['any', 'Any is true']])} /> : null}
            {rules.map((r, ri) => (
              <Rule key={ri} rule={r} answers={answers} onChange={(next) => upd(i, { rules: rules.map((x, j) => (j === ri ? next : x)) })} onRemove={rules.length > 1 ? () => upd(i, { rules: rules.filter((_, j) => j !== ri) }) : null} />
            ))}
            <Add onClick={() => upd(i, { rules: [...rules, BLANK_RULE] })}>Add a check</Add>
          </div>
        )
      })}
      <Add onClick={() => set({ branches: [...branches, { id: uid('b'), label: `Path ${branches.length + 1}`, match: 'all', rules: [BLANK_RULE] }] })}>Add a path</Add>
      <p className="text-xs leading-relaxed text-ink-2">Paths are tried from the top. When none fits, the chat takes “Otherwise”.</p>
    </div>
  )
}

function SaveTo({ c, set, fields }) {
  const entity = c.saveTo?.entity || 'contact'
  const options = [
    ...(fields?.standard?.[entity] || []).map((f) => ({ value: f, label: words(f) })),
    ...(fields?.custom?.[entity] || []).map((f) => ({ value: `custom:${f.key}`, label: f.label })),
  ]
  return (
    <F label="Also save it in Grow">
      <div className="space-y-2">
        <Select value={entity} options={RECORDS} allowEmpty={false} searchable={false} onChange={(v) => set({ saveTo: { entity: v, field: '' } })} />
        <Select value={c.saveTo?.field || ''} options={options} placeholder="Do not save" onChange={(field) => set({ saveTo: { entity, field } })} />
      </div>
    </F>
  )
}

/** Settings of the selected step. Every change lands on the canvas as you type. */
export default function NodeConfig({ node, graph, fields, agents, problem, onChange, onDelete, onClose }) {
  const c = node.config || {}
  const set = (patch) => onChange({ ...c, ...patch }, Object.keys(patch)[0])
  const variables = variablesOf(graph)
  const answers = variables.filter((v) => v.group === 'Answers').map((v) => v.value)
  const meta = NODE_META[node.type] || {}
  const text = (key, label, more) => (
    <F label={label} help={more?.help}>
      <InsertField multiline rows={more?.rows || 4} maxLength={1000} aria-label={label} placeholder={more?.placeholder} variables={variables} value={c[key] || ''} onChange={(v) => set({ [key]: v })} />
    </F>
  )
  const line = (key, label, more = {}) => (
    <F label={label} help={more.help}>
      <Input aria-label={label} placeholder={more.placeholder} value={c[key] || ''} onChange={(e) => set({ [key]: more.word ? wordOnly(e.target.value) : e.target.value })} />
    </F>
  )
  const body = {
    message: () => text('text', 'Message'),
    end: () => text('text', 'Closing message', { help: 'Optional.' }),
    buttons: () => (
      <>
        {text('text', 'Message', { rows: 3 })}
        <F label="Show as"><SegmentedControl aria-label="Show as" value={c.style || 'buttons'} onChange={(style) => set({ style })} options={opts([['buttons', 'Buttons'], ['list', 'List']])} /></F>
        <Choices c={c} set={set} />
        {line('variable', 'Remember the choice as', { word: true, placeholder: 'topic', help: 'One word. Optional.' })}
      </>
    ),
    question: () => (
      <>
        {text('text', 'Question', { rows: 3 })}
        {line('variable', 'Remember the answer as', { word: true, placeholder: 'email', help: 'One word. You can use it in later messages.' })}
        <F label="Accept"><Select value={c.validate || 'text'} options={ANSWERS} allowEmpty={false} searchable={false} onChange={(validate) => set({ validate })} /></F>
        {c.validate === 'choice' ? <F label="Choices" help="Separate them with commas."><Input aria-label="Choices" value={(c.choices || []).join(', ')} onChange={(e) => set({ choices: list(e.target.value) })} /></F> : null}
        {c.validate && c.validate !== 'text' ? line('retryText', 'Say this when the answer does not fit', { placeholder: 'Please check that and try again.' }) : null}
        <SaveTo c={c} set={set} fields={fields} />
      </>
    ),
    condition: () => <Branches c={c} set={set} answers={answers} />,
    ai_agent: () => (
      <>
        {text('goal', 'What Nexa should do', { rows: 5, help: 'Nexa answers from your knowledge base and passes the chat to a person when it is not sure.' })}
        {text('message', 'Say this first', { rows: 2, help: 'Optional. Nexa writes everything after this.' })}
      </>
    ),
    assign: () => (
      <>
        {text('message', 'Say this first', { rows: 2, help: 'Optional.' })}
        <F label="Give the chat to"><Select value={c.userId || ''} placeholder="Whoever has the fewest chats" options={(agents || []).map((a) => ({ value: a.id, label: [a.firstName, a.lastName].filter(Boolean).join(' ') || a.username || a.email }))} onChange={(v) => set({ userId: v ? Number(v) : null })} /></F>
      </>
    ),
    create_lead_deal: () => (
      <>
        <Checkbox label="Also create a deal" checked={c.createDeal !== false} onChange={(createDeal) => set({ createDeal })} />
        {c.createDeal !== false ? (
          <>
            <F label="Deal name"><InsertField aria-label="Deal name" variables={variables} value={c.dealName || ''} onChange={(dealName) => set({ dealName })} /></F>
            <F label="Deal value" help="Optional. A number, or an answer such as the budget."><InsertField aria-label="Deal value" variables={variables} value={c.dealValue || ''} onChange={(dealValue) => set({ dealValue })} /></F>
          </>
        ) : null}
        <p className="text-xs leading-relaxed text-ink-2">Someone who is already in Grow is not added twice.</p>
      </>
    ),
    delay: () => (
      <F label="Wait for">
        <div className="grid grid-cols-2 gap-2">
          <Input type="number" min={1} aria-label="How long" value={c.duration || ''} onChange={(e) => set({ duration: Number(e.target.value) })} />
          <Select value={c.unit || 'minutes'} options={opts([['minutes'], ['hours'], ['days']])} allowEmpty={false} searchable={false} onChange={(unit) => set({ unit })} />
        </div>
      </F>
    ),
    api_call: () => (
      <>
        <F label="Method"><Select value={c.method || 'GET'} options={opts([['GET'], ['POST'], ['PUT'], ['PATCH']])} allowEmpty={false} searchable={false} onChange={(method) => set({ method })} /></F>
        <F label="Web address" help="A public https address."><InsertField aria-label="Web address" placeholder="https://" variables={variables} value={c.url || ''} onChange={(url) => set({ url })} /></F>
        {line('headers', 'Headers', { placeholder: '{ "X-Key": "…" }', help: 'Optional, as JSON.' })}
        {c.method && c.method !== 'GET' ? text('body', 'Body', { rows: 3, help: 'As JSON.' }) : null}
        {line('saveAs', 'Remember the result as', { word: true, placeholder: 'result' })}
        {line('responsePath', 'Part of the response to keep', { placeholder: 'order.state', help: 'Leave empty to keep all of it.' })}
      </>
    ),
  }[node.type]

  return (
    <FlowPanel
      icon={meta.icon}
      tint={meta.tint}
      title={meta.label || 'Unknown step'}
      subtitle={meta.hint}
      onClose={onClose}
      footer={(
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={onDelete}><Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete step</Button>
          <Button variant="secondary" size="sm" rounded="pill" onClick={onClose}>Done</Button>
        </div>
      )}
    >
      <div key={node.id} className="fudge-fade space-y-5">
        {body?.()}
        {problem ? <InlineNotice tone="warning">{problem}</InlineNotice> : null}
      </div>
    </FlowPanel>
  )
}
