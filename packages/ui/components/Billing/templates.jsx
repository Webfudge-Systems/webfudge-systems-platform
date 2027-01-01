/**
 * The five printed designs. Each takes the same document and returns its page style, its heading, and `blocks`:
 * pieces that never split across two pages. Printed paper keeps its own colours, so these are not app tokens.
 * Kept to CSS that the PDF export can draw: no object-fit, no repeating gradients.
 */
import { Fragment } from 'react'

const INK = '#15140F'
const SOFT = '#5F5E57'
const FAINT = '#8C8A80'
const RULE = '#E4E2D8'
const SANS = "'Host Grotesk', 'Segoe UI', Arial, sans-serif"
const SERIF = "Georgia, 'Times New Roman', serif"

const tint = (hex, a) => {
  const n = parseInt(hex.slice(1), 16)
  const mix = (c) => Math.round(255 - (255 - c) * a)
  return `rgb(${mix((n >> 16) & 255)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`
}
/** Readable text on a block of the chosen colour. */
const on = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 165 ? INK : '#FFFFFF'
}

const Lines = ({ items, style }) => items.filter(Boolean).map((t, i) => <div key={i} style={{ whiteSpace: 'pre-line', ...style }}>{t}</div>)
const who = (p) => ({ title: p.company || p.name, rest: [p.company && p.name ? p.name : '', p.address, p.email, p.phone, p.gstin ? `GSTIN ${p.gstin}` : ''] })

function Logo({ doc, size = 48, color = INK, square = false }) {
  if (doc.from.logo) return <img src={doc.from.logo} alt="" crossOrigin="anonymous" style={{ maxHeight: size, maxWidth: size * 3.4, width: 'auto', height: 'auto', display: 'block' }} />
  const mark = (doc.from.name || 'Your business').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
  return <div style={{ width: size, height: size, lineHeight: `${size}px`, textAlign: 'center', borderRadius: square ? 0 : size / 4, background: color, color: on(color.startsWith('#') ? color : INK), fontWeight: 700, fontSize: size * 0.36 }}>{mark}</div>
}

function Party({ label, party, th }) {
  const w = who(party)
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={th.label}>{label}</div>
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 2 }}>{w.title || ' '}</div>
      <Lines items={w.rest} style={{ color: SOFT }} />
    </div>
  )
}

const COLS = (doc) => [
  { key: 'name', label: 'Item', flex: 1 },
  { key: 'qty', label: 'Qty', w: 64, end: true },
  { key: 'rate', label: doc.lines.some((l) => l.off) ? 'Price' : 'Rate', w: 104, end: true },
  ...(doc.lines.some((l) => l.off) ? [{ key: 'off', label: 'Off', w: 46, end: true }] : []),
  ...(doc.hasTax ? [{ key: 'tax', label: 'GST', w: 50, end: true }] : []),
  { key: 'amount', label: 'Amount', w: 112, end: true },
]
const cellStyle = (c) => ({ width: c.w, flex: c.flex ? '1 1 0' : '0 0 auto', minWidth: 0, textAlign: c.end ? 'right' : 'left', paddingLeft: c.end ? 8 : 0 })

function TableHead({ doc, th }) {
  return <div style={{ display: 'flex', ...th.thead }}>{COLS(doc).map((c) => <div key={c.key} style={cellStyle(c)}>{c.label}</div>)}</div>
}
function TableRow({ doc, line, i, th }) {
  const val = {
    name: <><div style={{ fontWeight: 600 }}>{line.name}</div>{line.description ? <div style={{ color: SOFT, fontSize: 11, whiteSpace: 'pre-line' }}>{line.description}</div> : null}{line.code ? <div style={{ color: FAINT, fontSize: 10.5 }}>HSN/SAC {line.code}</div> : null}</>,
    qty: `${line.qty}${line.unit ? ` ${line.unit}` : ''}`, rate: line.rate, off: line.off ? `${line.off}%` : '', tax: `${line.tax}%`, amount: <span style={{ fontWeight: 600 }}>{line.amount}</span>,
  }
  return <div style={{ display: 'flex', ...th.row, ...(th.zebra && i % 2 ? { background: th.zebra } : {}) }}>{COLS(doc).map((c) => <div key={c.key} style={cellStyle(c)}>{val[c.key]}</div>)}</div>
}

const Totals = ({ doc, th, grand = true, width = 260 }) => (
  <div style={{ width, marginLeft: 'auto' }}>
    {doc.totals.map((t, i) => <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', color: SOFT }}><span>{t.label}</span><span style={{ color: INK }}>{t.value}</span></div>)}
    {grand ? <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 6, ...th.grand }}><span>{doc.dueText}</span><span style={{ fontSize: 17, fontWeight: 700 }}>{doc.dueValue}</span></div> : null}
  </div>
)
const Payment = ({ doc, th }) => (doc.payment.length ? <div><div style={th.label}>Pay to</div>{doc.payment.map(([k, v]) => <div key={k} style={{ display: 'flex', marginBottom: 1 }}><span style={{ color: SOFT, width: 88, flexShrink: 0 }}>{k}</span><span style={{ fontWeight: 500 }}>{v}</span></div>)}</div> : null)
const Words = ({ label, text, th }) => (text ? <div><div style={th.label}>{label}</div><div style={{ color: SOFT, whiteSpace: 'pre-line' }}>{text}</div></div> : null)
const Sign = ({ doc }) => (doc.signature ? <div style={{ width: 170, textAlign: 'center', marginLeft: 'auto' }}><div style={{ height: 40 }} /><div style={{ borderTop: `1px solid ${INK}`, paddingTop: 5, fontSize: 11, color: SOFT }}>{doc.person || `For ${doc.from.name || 'the business'}`}</div></div> : null)

/** Payment, notes, terms and signature in two columns; empty ones take no room. */
function Closing({ doc, th }) {
  const left = [doc.payment.length ? <Payment key="p" doc={doc} th={th} /> : null, doc.notes ? <Words key="n" label="Notes" text={doc.notes} th={th} /> : null].filter(Boolean)
  const right = [doc.terms ? <Words key="t" label="Terms" text={doc.terms} th={th} /> : null, doc.signature ? <Sign key="s" doc={doc} /> : null].filter(Boolean)
  if (!left.length && !right.length) return null
  const col = { flex: 1, minWidth: 0 }
  const stack = (items) => items.map((n, i) => <div key={i} style={{ marginTop: i ? 18 : 0 }}>{n}</div>)
  return <div style={{ display: 'flex', gap: 40 }}><div style={col}>{stack(left.length ? left : right.slice(0, 1))}</div><div style={col}>{stack(left.length ? right : right.slice(1))}</div></div>
}

const contactLine = (doc) => [doc.from.email, doc.from.phone, doc.from.website].filter(Boolean).join('   ·   ')
const facts = (doc) => [['Date', doc.date], [doc.dueLabel, doc.due]].filter(([, v]) => v)

/** Items table as blocks: heading repeats on every page the rows run onto. */
const tableBlocks = (doc, th) => doc.lines.map((l, i) => ({ key: `line${i}`, head: 'items', node: <TableRow doc={doc} line={l} i={i} th={th} /> }))

/** Proposal text as blocks, one per paragraph or point, with the price table in its place. */
function sectionBlocks(doc, th, price) {
  const out = []
  doc.sections.forEach((s, n) => {
    if (s.price) { out.push({ key: 'price', stick: true, node: <div style={th.h2}>Price</div> }, ...price); return }
    const add = (key, node, stick) => out.push({ key: `${n}-${key}`, node, stick })
    add('h', <div style={th.h2}>{s.title}</div>, true)
    if (s.body) s.body.split(/\n{2,}/).forEach((t, i) => add(`b${i}`, <div style={{ color: SOFT, whiteSpace: 'pre-line', marginBottom: 8 }}>{t}</div>))
    s.items?.forEach((it, i) => add(`i${i}`, <div style={{ marginBottom: 12 }}><div style={{ fontWeight: 600, fontSize: 13 }}>{it.name}</div>{it.body ? <div style={{ color: SOFT, whiteSpace: 'pre-line' }}>{it.body}</div> : null}{it.note ? <div style={{ color: FAINT, whiteSpace: 'pre-line', marginTop: 2 }}>{it.note}</div> : null}</div>))
    s.list?.forEach((t, i) => add(`l${i}`, <div style={{ display: 'flex', marginBottom: 4, color: SOFT }}><span style={{ width: 16, flexShrink: 0, color: th.accent }}>•</span><span>{t}</span></div>))
    if (s.table) {
      const cell = (i) => ({ width: [0, 70, 120][i], flex: i ? '0 0 auto' : '1 1 0', textAlign: i ? 'right' : 'left' })
      add('th', <div style={{ display: 'flex', ...th.thead }}>{s.table.head.map((h, i) => <div key={h} style={cell(i)}>{h}</div>)}</div>, true)
      s.table.rows.forEach((r, i) => add(`r${i}`, <div style={{ display: 'flex', ...th.row }}><div style={cell(0)}><div style={{ fontWeight: 600 }}>{r[0]}</div>{r[3] ? <div style={{ color: SOFT, fontSize: 11 }}>{r[3]}</div> : null}</div><div style={cell(1)}>{r[1]}</div><div style={{ ...cell(2), fontWeight: 600 }}>{r[2]}</div></div>))
    }
  })
  return out
}

const block = (key, node, gap = 0) => ({ key, node: gap ? <div style={{ paddingTop: gap }}>{node}</div> : node })
const body = (doc, th, { totals, closing = true, before } = {}) => {
  const price = [...tableBlocks(doc, th), block('totals', totals || <Totals doc={doc} th={th} />, 14)]
  const main = doc.sections ? sectionBlocks(doc, th, price) : price
  const subject = doc.subject && doc.kind !== 'invoice' ? [block('subject', <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 14, ...th.subject }}>{doc.subject}</div>)] : []
  const end = closing ? <Closing doc={doc} th={th} /> : null
  return [...(before || []), ...subject, ...main, ...(end && (doc.payment.length || doc.notes || doc.terms || doc.signature) ? [block('closing', end, 30)] : [])]
}

/** Thin diagonal lines behind the total, drawn as shapes so the PDF keeps them. */
const Hatch = ({ w, h }) => (
  <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: 'absolute', left: 0, top: 0 }}>
    {Array.from({ length: Math.ceil((w + h) / 7) }, (_, i) => <line key={i} x1={i * 7} y1="0" x2={i * 7 - h} y2={h} stroke="#DCDAD0" strokeWidth="1" />)}
  </svg>
)

function classic(doc, accent) {
  const th = {
    accent, label: { fontWeight: 700, fontSize: 11.5, marginBottom: 6 }, h2: { fontWeight: 700, fontSize: 14, margin: '18px 0 8px' },
    thead: { fontWeight: 700, fontSize: 11, padding: '11px 12px', borderTop: `2px solid ${INK}`, borderBottom: `1px solid ${RULE}` }, row: { padding: '10px 12px', borderBottom: `1px solid ${RULE}` },
    grand: { fontWeight: 700, borderTop: `2px solid ${INK}`, paddingTop: 8 },
  }
  const box = Math.max(190, doc.dueValue.length * 16 + 32)
  const totals = (
    <div style={{ display: 'flex', alignItems: 'flex-start' }}>
      <div><div style={th.label}>{doc.dueText}</div><div style={{ position: 'relative', width: box, height: 62 }}><Hatch w={box} h={62} /><div style={{ position: 'relative', fontSize: 26, lineHeight: '62px', paddingLeft: 16 }}>{doc.dueValue}</div></div></div>
      <Totals doc={doc} th={th} grand={false} />
    </div>
  )
  return {
    font: SANS, pad: [52, 60, 64],
    head: (
      <div style={{ paddingBottom: 26 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}><Logo doc={doc} size={44} color={accent} square /><div style={{ fontWeight: 700, fontSize: 17, maxWidth: 260 }}>{doc.from.name || 'Your business'}</div></div>
          <div style={{ textAlign: 'right' }}><div style={{ fontWeight: 800, fontSize: doc.title.length > 10 ? 25 : 36, lineHeight: 1.05, letterSpacing: '-0.5px' }}>{doc.title.toUpperCase()}</div><div style={{ fontWeight: 600, marginTop: 4 }}>{doc.number}</div></div>
        </div>
        <div style={{ display: 'flex', gap: 32, background: '#F3F3F1', padding: '22px 26px', marginTop: 30 }}>
          <Party label={doc.toLabel} party={doc.to} th={th} />
          <Party label={doc.shipTo ? 'Ship to' : 'From'} party={doc.shipTo || doc.from} th={th} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 24 }}>{facts(doc).map(([k, v]) => <div key={k}><span style={{ color: SOFT }}>{k}: </span><span style={{ fontWeight: 600 }}>{v}</span></div>)}</div>
      </div>
    ),
    tableHead: <TableHead doc={doc} th={th} />, blocks: body(doc, th, { totals }),
    runner: contactLine(doc) && <span>{contactLine(doc)}</span>,
  }
}

function modern(doc, accent) {
  const line = `1.5px solid ${accent}`
  const th = {
    accent, label: { fontWeight: 700, fontSize: 11.5, marginBottom: 4, color: accent }, h2: { fontWeight: 700, fontSize: 15, margin: '18px 0 8px', color: accent },
    thead: { color: accent, fontWeight: 700, fontSize: 11, padding: '10px 0', borderTop: line, borderBottom: line }, row: { padding: '13px 0' }, grand: { borderTop: line, paddingTop: 9, fontWeight: 700 },
  }
  return {
    font: SANS, pad: [60, 64, 60],
    head: (
      <div style={{ paddingBottom: 28 }}>
        <div style={{ display: 'flex', gap: 40 }}>
          <div style={{ flex: 1.3 }}><div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 50 }}><Logo doc={doc} size={46} color={accent} /><div style={{ fontWeight: 700, fontSize: 18, lineHeight: 1.15 }}>{doc.from.name || 'Your business'}</div></div></div>
          <div style={{ flex: 1 }}><div style={{ fontWeight: 800, fontSize: doc.title.length > 10 ? 24 : 36, lineHeight: 1, letterSpacing: '-0.8px' }}>{doc.title.toUpperCase()}</div><div style={{ fontWeight: 600, marginTop: 6 }}>{doc.date}</div></div>
        </div>
        <div style={{ display: 'flex', gap: 40, marginTop: 30 }}>
          <div style={{ flex: 1.3 }}><div style={{ fontWeight: 700 }}>From</div><Lines items={[doc.from.address, doc.from.email, doc.from.phone, doc.from.gstin && `GSTIN ${doc.from.gstin}`]} style={{ color: SOFT }} /></div>
          <div style={{ flex: 1 }}><div style={{ fontWeight: 700 }}>{doc.toLabel}</div><div style={{ fontWeight: 600 }}>{who(doc.to).title}</div><Lines items={who(doc.to).rest} style={{ color: SOFT }} /></div>
        </div>
        <div style={{ display: 'flex', gap: 40, marginTop: 26 }}>
          <div style={{ flex: 1.3, display: 'flex', gap: 36 }}>
            <div><div style={{ fontWeight: 700 }}>Number</div><div style={{ color: accent, fontWeight: 700 }}>{doc.number || 'Set when saved'}</div></div>
            {doc.due ? <div><div style={{ fontWeight: 700 }}>{doc.dueLabel}</div><div style={{ color: accent, fontWeight: 700 }}>{doc.due}</div></div> : null}
          </div>
          <div style={{ flex: 1 }}><div style={{ fontWeight: 700 }}>{doc.dueText}</div><div style={{ fontWeight: 700, fontSize: 22, lineHeight: 1.2 }}>{doc.dueValue}</div></div>
        </div>
        {doc.shipTo ? <div style={{ marginTop: 18 }}><span style={{ fontWeight: 700 }}>Ship to </span><span style={{ color: SOFT }}>{[doc.shipTo.name, doc.shipTo.address].filter(Boolean).join(', ').replace(/\n/g, ', ')}</span></div> : null}
      </div>
    ),
    tableHead: <TableHead doc={doc} th={th} />, blocks: body(doc, th, { closing: false }),
    foot: doc.payment.length || doc.notes || doc.terms || doc.signature ? <div style={{ background: tint(accent, 0.1), padding: '26px 64px 46px' }}><Closing doc={doc} th={th} /></div> : null,
    runner: contactLine(doc) && <span>{contactLine(doc)}</span>,
  }
}

function minimal(doc, accent) {
  const th = {
    accent, label: { color: FAINT, fontSize: 11, marginBottom: 5 }, h2: { fontWeight: 600, fontSize: 14, margin: '20px 0 8px' },
    thead: { color: FAINT, fontSize: 11, padding: '0 0 9px', borderBottom: `1px solid ${RULE}` }, row: { padding: '13px 0', borderBottom: `1px solid ${RULE}` }, grand: { paddingTop: 10, fontWeight: 600, color: INK },
  }
  return {
    font: SANS, pad: [64, 68, 64],
    head: (
      <div style={{ paddingBottom: 40 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}><Logo doc={doc} size={40} color={accent} /><div style={{ textAlign: 'right', color: SOFT }}><div style={{ color: INK, fontWeight: 600 }}>{doc.title}</div><div>{doc.number}</div></div></div>
        <div style={{ marginTop: 44, color: FAINT, fontSize: 11 }}>{doc.dueText}{doc.due ? `, ${doc.kind === 'invoice' ? 'due' : 'valid until'} ${doc.due}` : ''}</div>
        <div style={{ fontSize: 38, fontWeight: 500, letterSpacing: '-1.2px', lineHeight: 1.15 }}>{doc.dueValue}</div>
        <div style={{ display: 'flex', gap: 28, marginTop: 34 }}>
          <Party label={doc.toLabel} party={doc.to} th={th} /><Party label="From" party={doc.from} th={th} />
          {doc.shipTo ? <Party label="Ship to" party={doc.shipTo} th={th} /> : null}
          <div style={{ width: 92 }}><div style={th.label}>Date</div><div>{doc.date}</div></div>
        </div>
      </div>
    ),
    tableHead: <TableHead doc={doc} th={th} />, blocks: body(doc, th), runner: null,
  }
}

function bold(doc, accent) {
  const fg = on(accent)
  const quiet = fg === INK ? 'rgba(21,20,15,0.7)' : 'rgba(255,255,255,0.78)'
  const th = {
    accent, label: { fontWeight: 600, fontSize: 11, marginBottom: 5, color: FAINT }, h2: { fontWeight: 700, fontSize: 16, margin: '20px 0 8px' },
    thead: { background: tint(accent, 0.12), fontWeight: 600, fontSize: 11, padding: '10px 14px', borderRadius: 8 }, row: { padding: '12px 14px', borderBottom: `1px solid ${RULE}` },
    grand: { background: accent, color: fg, borderRadius: 8, padding: '11px 14px', fontWeight: 600 },
  }
  return {
    font: SANS, pad: [0, 54, 60], bleed: true,
    head: (
      <div style={{ margin: '0 -54px 30px' }}>
        <div style={{ background: accent, color: fg, padding: '48px 54px 40px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>{doc.from.logo ? <div style={{ background: '#FFFFFF', borderRadius: 10, padding: 8 }}><Logo doc={doc} size={34} /></div> : null}<div style={{ fontWeight: 600, fontSize: 17 }}>{doc.from.name || 'Your business'}</div></div>
            <div style={{ color: quiet }}>{doc.number}</div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 40 }}>
            <div style={{ fontWeight: 700, fontSize: doc.title.length > 10 ? 34 : 50, lineHeight: 1, letterSpacing: '-1.6px' }}>{doc.title}</div>
            <div style={{ textAlign: 'right' }}><div style={{ color: quiet }}>{doc.dueText}</div><div style={{ fontWeight: 700, fontSize: 24, lineHeight: 1.2 }}>{doc.dueValue}</div></div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 28, padding: '28px 54px 0' }}>
          <Party label={doc.toLabel} party={doc.to} th={th} /><Party label={doc.shipTo ? 'Ship to' : 'From'} party={doc.shipTo || doc.from} th={th} />
          <div style={{ width: 110 }}>{facts(doc).map(([k, v]) => <div key={k} style={{ marginBottom: 10 }}><div style={th.label}>{k}</div><div style={{ fontWeight: 600 }}>{v}</div></div>)}</div>
        </div>
      </div>
    ),
    tableHead: <TableHead doc={doc} th={th} />, blocks: body(doc, th), runner: contactLine(doc) && <span>{contactLine(doc)}</span>,
  }
}

function elegant(doc, accent) {
  const th = {
    accent, label: { fontFamily: SERIF, fontStyle: 'italic', color: accent, fontSize: 13, marginBottom: 4 }, h2: { fontFamily: SERIF, fontSize: 18, margin: '20px 0 8px' }, subject: { fontFamily: SERIF, fontWeight: 400, fontSize: 21 },
    thead: { fontFamily: SERIF, fontStyle: 'italic', fontSize: 12.5, color: SOFT, padding: '9px 0', borderTop: `1px solid ${INK}`, borderBottom: `1px solid ${INK}` }, row: { padding: '12px 0', borderBottom: `1px solid ${RULE}` },
    grand: { fontFamily: SERIF, borderTop: `1px solid ${INK}`, borderBottom: `3px double ${INK}`, padding: '9px 0' },
  }
  return {
    font: SANS, pad: [58, 66, 62],
    head: (
      <div style={{ paddingBottom: 30 }}>
        <div style={{ textAlign: 'center' }}>
          {doc.from.logo ? <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}><Logo doc={doc} size={44} /></div> : null}
          <div style={{ fontFamily: SERIF, fontSize: 26 }}>{doc.from.name || 'Your business'}</div>
          <div style={{ color: SOFT, marginTop: 3 }}>{[doc.from.address?.replace(/\n/g, ', '), doc.from.gstin && `GSTIN ${doc.from.gstin}`].filter(Boolean).join('   ·   ')}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, margin: '26px 0' }}><div style={{ flex: 1, height: 1, background: accent }} /><div style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: 21, color: accent }}>{doc.title}{doc.number ? ` ${doc.number}` : ''}</div><div style={{ flex: 1, height: 1, background: accent }} /></div>
        <div style={{ display: 'flex', gap: 32 }}>
          <Party label={doc.toLabel} party={doc.to} th={th} />{doc.shipTo ? <Party label="Ship to" party={doc.shipTo} th={th} /> : null}
          <div style={{ width: 170, textAlign: 'right' }}>{facts(doc).map(([k, v]) => <Fragment key={k}><div style={{ ...th.label, marginBottom: 0 }}>{k}</div><div style={{ marginBottom: 8 }}>{v}</div></Fragment>)}</div>
        </div>
      </div>
    ),
    tableHead: <TableHead doc={doc} th={th} />, blocks: body(doc, th), runner: contactLine(doc) && <span>{contactLine(doc)}</span>,
  }
}

export const TEMPLATES = {
  modern: { label: 'Modern', hint: 'Your colour on rules and headings', build: modern },
  classic: { label: 'Classic', hint: 'Black and white, hatched total', build: classic },
  minimal: { label: 'Minimal', hint: 'Quiet, the amount comes first', build: minimal },
  bold: { label: 'Bold', hint: 'A full band of your colour', build: bold },
  elegant: { label: 'Elegant', hint: 'Centred, with a serif heading', build: elegant },
}
