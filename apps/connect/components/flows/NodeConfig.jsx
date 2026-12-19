'use client'

import { SelectField } from '@webfudge/ui'
import { Plus, Trash2 } from 'lucide-react'
import { NODE_META, TRIGGERS, uid } from './nodeMeta'

const inputCls = 'w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm dark:border-neutral-700 dark:bg-neutral-950'
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const OPS = [['eq', 'is'], ['neq', 'is not'], ['contains', 'contains'], ['gt', '>'], ['gte', '>='], ['lt', '<'], ['lte', '<='], ['exists', 'is filled'], ['empty', 'is empty']]

function F({ label, hint, children }) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 block text-xs font-medium text-ink-2 dark:text-neutral-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-ink-2 dark:text-neutral-400">{hint}</span>}
    </label>
  )
}

/** Variable references available in the flow, for hints. */
export function variablesOf(graph) {
  const out = new Set()
  for (const n of graph.nodes) {
    const c = n.config || {}
    if (c.variable) out.add(c.variable)
    if (c.saveAs) out.add(c.saveAs)
  }
  return [...out]
}

export function TriggerConfig({ flow, onChange }) {
  const cfg = flow.triggerConfig || {}
  const hours = { enabled: true, timezone: 'Asia/Kolkata', days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00', ...(cfg.hours || {}) }
  const setCfg = (patch) => onChange({ triggerConfig: { ...cfg, ...patch } })
  return (
    <div>
      <F label="This flow starts on">
        <SelectField className={inputCls} value={flow.triggerType} onChange={(e) => onChange({ triggerType: e.target.value, triggerConfig: {} })}>
          {TRIGGERS.map((t) => <option key={t.value} value={t.value} disabled={t.unavailable}>{t.label}{t.unavailable ? ' (coming soon)' : ''}</option>)}
        </SelectField>
      </F>
      {flow.triggerType === 'keyword' && (
        <>
          <F label="Keywords" hint="Comma separated, for example: pricing, demo, book">
            <input className={inputCls} value={(cfg.keywords || []).join(', ')} onChange={(e) => setCfg({ keywords: e.target.value.split(',').map((k) => k.trim()).filter(Boolean) })} />
          </F>
          <F label="Match">
            <SelectField className={inputCls} value={cfg.match || 'contains'} onChange={(e) => setCfg({ match: e.target.value })}>
              <option value="contains">Message contains the keyword</option>
              <option value="exact">Message is exactly the keyword</option>
            </SelectField>
          </F>
        </>
      )}
      {flow.triggerType === 'first_message' && <p className="text-xs text-ink-2 dark:text-neutral-400">Starts when a new contact sends their first message. Keyword flows take priority.</p>}
      {flow.triggerType === 'outside_hours' && (
        <>
          <p className="mb-2 text-xs text-ink-2 dark:text-neutral-400">Starts when a message arrives outside these hours. Leave "use website chat hours" on to follow the chat widget settings.</p>
          <label className="mb-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={!cfg.hours} onChange={(e) => setCfg({ hours: e.target.checked ? undefined : hours })} /> Use website chat hours</label>
          {cfg.hours && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1">
                {DAYS.map((d, i) => (
                  <button key={d} type="button" onClick={() => setCfg({ hours: { ...hours, days: hours.days.includes(i) ? hours.days.filter((x) => x !== i) : [...hours.days, i] } })}
                    className={`rounded border px-1.5 py-0.5 text-[11px] ${hours.days.includes(i) ? 'border-accent-soft bg-sand-soft text-accent dark:bg-orange-950' : 'border-line dark:border-neutral-700'}`}>{d}</button>
                ))}
              </div>
              <div className="flex gap-2">
                <input type="time" className={inputCls} value={hours.start} onChange={(e) => setCfg({ hours: { ...hours, start: e.target.value } })} />
                <input type="time" className={inputCls} value={hours.end} onChange={(e) => setCfg({ hours: { ...hours, end: e.target.value } })} />
              </div>
              <input className={inputCls} value={hours.timezone} onChange={(e) => setCfg({ hours: { ...hours, timezone: e.target.value } })} aria-label="Timezone" />
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default function NodeConfig({ node, graph, fields, agents, onChange, onDelete }) {
  const c = node.config || {}
  const set = (patch) => onChange({ ...c, ...patch })
  const vars = variablesOf(graph)
  const meta = NODE_META[node.type]
  const fieldOptions = () => {
    const ent = c.saveTo?.entity || 'contact'
    const std = fields?.standard?.[ent] || []
    const custom = fields?.custom?.[ent] || []
    return (
      <SelectField className={inputCls} value={c.saveTo?.field || ''} onChange={(e) => set({ saveTo: { entity: ent, field: e.target.value } })}>
        <option value="">Do not save to Grow</option>
        {std.map((f) => <option key={f} value={f}>{f === 'fullName' ? 'Full name' : f}</option>)}
        {custom.map((f) => <option key={f.key} value={`custom:${f.key}`}>{f.label} (custom)</option>)}
      </SelectField>
    )
  }
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{meta?.label}</h3>
        {node.type !== 'start' && <button onClick={onDelete} className="rounded p-1 text-rose-ink hover:bg-rose-soft dark:hover:bg-red-950" aria-label="Delete step"><Trash2 className="h-4 w-4" /></button>}
      </div>

      {['message', 'end'].includes(node.type) && (
        <F label={node.type === 'end' ? 'Closing message (optional)' : 'Message'} hint="Use {{name}} to insert an answer. Contact details: {{contact.firstName}}.">
          <textarea className={inputCls} rows={4} maxLength={1000} value={c.text || ''} onChange={(e) => set({ text: e.target.value })} />
        </F>
      )}

      {node.type === 'buttons' && (
        <>
          <F label="Message"><textarea className={inputCls} rows={3} maxLength={1000} value={c.text || ''} onChange={(e) => set({ text: e.target.value })} /></F>
          <F label="Show as">
            <SelectField className={inputCls} value={c.style || 'buttons'} onChange={(e) => set({ style: e.target.value })}>
              <option value="buttons">Buttons (up to 3)</option>
              <option value="list">List</option>
            </SelectField>
          </F>
          <F label="Save choice as variable (optional)"><input className={inputCls} value={c.variable || ''} onChange={(e) => set({ variable: e.target.value.replace(/\W/g, '') })} /></F>
          <span className="mb-1 block text-xs font-medium">Options</span>
          {(c.options || []).map((o, i) => (
            <div key={o.id} className="mb-1.5 flex gap-1.5">
              <input className={inputCls} maxLength={24} value={o.title} aria-label={`Option ${i + 1}`} onChange={(e) => set({ options: c.options.map((x) => (x.id === o.id ? { ...x, title: e.target.value } : x)) })} />
              <button className="rounded p-1.5 text-ink-2 hover:bg-canvas dark:hover:bg-neutral-800" aria-label="Remove option" onClick={() => set({ options: c.options.filter((x) => x.id !== o.id) })}><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          {(c.options || []).length < 10 && <button className="mb-3 flex items-center gap-1 text-xs text-accent" onClick={() => set({ options: [...(c.options || []), { id: uid('o'), title: `Option ${(c.options || []).length + 1}` }] })}><Plus className="h-3.5 w-3.5" /> Add option</button>}
        </>
      )}

      {node.type === 'question' && (
        <>
          <F label="Question"><textarea className={inputCls} rows={3} maxLength={1000} value={c.text || ''} onChange={(e) => set({ text: e.target.value })} /></F>
          <F label="Store the answer as" hint="Used later as {{variable}}"><input className={inputCls} value={c.variable || ''} onChange={(e) => set({ variable: e.target.value.replace(/\W/g, '') })} /></F>
          <F label="Accepted answer">
            <SelectField className={inputCls} value={c.validate || 'text'} onChange={(e) => set({ validate: e.target.value })}>
              <option value="text">Any text</option><option value="number">Number</option><option value="phone">Phone number</option><option value="email">Email address</option><option value="choice">One of the choices</option>
            </SelectField>
          </F>
          {c.validate === 'choice' && <F label="Choices" hint="Comma separated"><input className={inputCls} value={(c.choices || []).join(', ')} onChange={(e) => set({ choices: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></F>}
          <F label="Message when the answer is not valid (optional)"><input className={inputCls} value={c.retryText || ''} onChange={(e) => set({ retryText: e.target.value })} /></F>
          <F label="Also save the answer to Grow">
            <SelectField className={`${inputCls} mb-1.5`} aria-label="Grow record" value={c.saveTo?.entity || 'contact'} onChange={(e) => set({ saveTo: { entity: e.target.value, field: '' } })}>
              <option value="contact">Contact</option><option value="lead">Lead (saved once the lead exists)</option><option value="deal">Deal (saved once the deal exists)</option>
            </SelectField>
            {fieldOptions()}
          </F>
        </>
      )}

      {node.type === 'condition' && (
        <>
          {(c.branches || []).map((b, bi) => (
            <div key={b.id} className="mb-3 rounded-lg border border-line p-2 dark:border-neutral-700">
              <div className="mb-1.5 flex gap-1.5">
                <input className={inputCls} value={b.label} aria-label="Branch name" onChange={(e) => set({ branches: c.branches.map((x, i) => (i === bi ? { ...x, label: e.target.value } : x)) })} />
                <button className="rounded p-1.5 text-ink-2 hover:bg-canvas dark:hover:bg-neutral-800" aria-label="Remove branch" onClick={() => set({ branches: c.branches.filter((_, i) => i !== bi) })}><Trash2 className="h-4 w-4" /></button>
              </div>
              <SelectField className={`${inputCls} mb-1.5`} value={b.match || 'all'} onChange={(e) => set({ branches: c.branches.map((x, i) => (i === bi ? { ...x, match: e.target.value } : x)) })}>
                <option value="all">All rules match</option><option value="any">Any rule matches</option>
              </SelectField>
              {(b.rules || []).map((r, ri) => {
                const upd = (patch) => set({ branches: c.branches.map((x, i) => (i === bi ? { ...x, rules: x.rules.map((y, j) => (j === ri ? { ...y, ...patch } : y)) } : x)) })
                return (
                  <div key={ri} className="mb-1.5 space-y-1 rounded bg-canvas p-1.5 dark:bg-neutral-800">
                    <SelectField className={inputCls} value={r.kind || 'var'} onChange={(e) => upd({ kind: e.target.value })}>
                      <option value="var">An answer</option><option value="contact">A contact field</option><option value="hours">Business hours</option>
                    </SelectField>
                    {r.kind === 'hours' ? (
                      <SelectField className={inputCls} value={r.is || 'open'} onChange={(e) => upd({ is: e.target.value })}><option value="open">We are open</option><option value="closed">We are closed</option></SelectField>
                    ) : (
                      <>
                        {r.kind === 'contact'
                          ? <SelectField className={inputCls} value={r.field || ''} onChange={(e) => upd({ field: e.target.value })}><option value="">Field…</option>{['firstName', 'lastName', 'email', 'phone', 'companyName', 'city'].map((f) => <option key={f}>{f}</option>)}</SelectField>
                          : <input className={inputCls} list="flow-vars" placeholder="variable" value={r.name || ''} onChange={(e) => upd({ name: e.target.value })} />}
                        <SelectField className={inputCls} value={r.op || 'eq'} onChange={(e) => upd({ op: e.target.value })}>{OPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</SelectField>
                        {!['exists', 'empty'].includes(r.op) && <input className={inputCls} placeholder="value" value={r.value ?? ''} onChange={(e) => upd({ value: e.target.value })} />}
                      </>
                    )}
                  </div>
                )
              })}
              <button className="flex items-center gap-1 text-xs text-accent" onClick={() => set({ branches: c.branches.map((x, i) => (i === bi ? { ...x, rules: [...(x.rules || []), { kind: 'var', name: '', op: 'eq', value: '' }] } : x)) })}><Plus className="h-3.5 w-3.5" /> Add rule</button>
            </div>
          ))}
          <datalist id="flow-vars">{vars.map((v) => <option key={v} value={v} />)}</datalist>
          <button className="mb-3 flex items-center gap-1 text-xs text-accent" onClick={() => set({ branches: [...(c.branches || []), { id: uid('b'), label: `Branch ${(c.branches || []).length + 1}`, match: 'all', rules: [{ kind: 'var', name: '', op: 'eq', value: '' }] }] })}><Plus className="h-3.5 w-3.5" /> Add branch</button>
        </>
      )}

      {node.type === 'api_call' && (
        <>
          <F label="Method"><SelectField className={inputCls} value={c.method || 'GET'} onChange={(e) => set({ method: e.target.value })}>{['GET', 'POST', 'PUT', 'PATCH'].map((m) => <option key={m}>{m}</option>)}</SelectField></F>
          <F label="Address" hint="Public https address only. Private networks are blocked. Answers can be used as {{order}}."><input className={inputCls} value={c.url || ''} onChange={(e) => set({ url: e.target.value })} /></F>
          <F label="Headers (JSON, optional)" hint="Stored with the flow. Keep long-lived secrets out of flows where possible."><input className={inputCls} value={c.headers || ''} onChange={(e) => set({ headers: e.target.value })} /></F>
          {c.method && c.method !== 'GET' && <F label="Body (JSON)"><textarea className={inputCls} rows={3} value={c.body || ''} onChange={(e) => set({ body: e.target.value })} /></F>}
          <F label="Save response value as"><input className={inputCls} value={c.saveAs || ''} onChange={(e) => set({ saveAs: e.target.value.replace(/\W/g, '') })} /></F>
          <F label="Path in the response" hint="For example status or order.state. Empty = the whole response."><input className={inputCls} value={c.responsePath || ''} onChange={(e) => set({ responsePath: e.target.value })} /></F>
          <p className="text-[11px] text-ink-2 dark:text-neutral-400">Times out after 5 seconds. Use the Error connection for failures.</p>
        </>
      )}

      {node.type === 'assign' && (
        <>
          <F label="Message before handing over (optional)"><textarea className={inputCls} rows={2} value={c.message || ''} onChange={(e) => set({ message: e.target.value })} /></F>
          <F label="Assign to">
            <SelectField className={inputCls} value={c.userId || ''} onChange={(e) => set({ userId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Least busy agent</option>
              {(agents || []).map((a) => <option key={a.id} value={a.id}>{[a.firstName, a.lastName].filter(Boolean).join(' ') || a.username || a.email}</option>)}
            </SelectField>
          </F>
          <p className="text-[11px] text-ink-2 dark:text-neutral-400">The bot stops and the chat goes to the inbox.</p>
        </>
      )}

      {node.type === 'create_lead_deal' && (
        <>
          <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={c.createDeal !== false} onChange={(e) => set({ createDeal: e.target.checked })} /> Also create a deal</label>
          {c.createDeal !== false && (
            <>
              <F label="Deal name"><input className={inputCls} value={c.dealName || ''} onChange={(e) => set({ dealName: e.target.value })} /></F>
              <F label="Deal value (optional)" hint="A number or {{budget}}"><input className={inputCls} value={c.dealValue || ''} onChange={(e) => set({ dealValue: e.target.value })} /></F>
            </>
          )}
          <p className="text-[11px] text-ink-2 dark:text-neutral-400">Uses Grow duplicate checks, so the same person is not added twice. Needs Fudge Grow.</p>
        </>
      )}

      {node.type === 'delay' && (
        <div className="flex gap-2">
          <F label="Wait"><input type="number" min="1" className={inputCls} value={c.duration || ''} onChange={(e) => set({ duration: Number(e.target.value) })} /></F>
          <F label="Unit"><SelectField className={inputCls} value={c.unit || 'minutes'} onChange={(e) => set({ unit: e.target.value })}>{['minutes', 'hours', 'days'].map((u) => <option key={u}>{u}</option>)}</SelectField></F>
        </div>
      )}
    </div>
  )
}
