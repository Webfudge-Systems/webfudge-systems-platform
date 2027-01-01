'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_ACCENT, DEFAULT_TEMPLATE } from './billing'
import { TEMPLATES } from './templates'

export const PAPER = { width: 794, height: 1123 } // A4 at 96 dpi
const RUNNER = 34 // room for the line at the foot of every page
const colour = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : DEFAULT_ACCENT)

/** Fills pages block by block. A heading stays with what follows it, and the item heading repeats on every page. */
function paginate(blocks, h, room) {
  const pages = [[]]
  let left = room(0) - h.head
  const turn = () => { pages.push([]); left = room(pages.length - 1) }
  blocks.forEach((b, i) => {
    const size = h.blocks[i] || 0
    const page = pages[pages.length - 1]
    const headed = b.head && !page.some((x) => x.head) ? h.table : 0
    const next = b.stick && blocks[i + 1] ? (h.blocks[i + 1] || 0) + (blocks[i + 1].head ? h.table : 0) : 0
    if (size + headed + next > left && (page.length || pages.length > 1 || h.head)) { if (page.length || pages.length === 1) turn() }
    const again = b.head && !pages[pages.length - 1].some((x) => x.head) ? h.table : 0
    pages[pages.length - 1].push(b)
    left -= size + again
  })
  if (h.foot > left) turn()
  return pages
}

/** The printed document at real A4 size, one element per page. Measures its own pieces to decide where pages turn. */
export function DocumentPaper({ doc, template = DEFAULT_TEMPLATE, accent, gap = 24, onPages }) {
  const t = useMemo(() => (TEMPLATES[template] || TEMPLATES[DEFAULT_TEMPLATE]).build(doc, colour(accent)), [doc, template, accent])
  const [pad, side, bottom] = t.pad
  const probe = useRef(null)
  const [pages, setPages] = useState(null)
  const [tick, setTick] = useState(0)

  useLayoutEffect(() => {
    const root = probe.current
    if (!root) return
    const size = (k) => root.querySelector(`[data-k="${k}"]`)?.offsetHeight || 0
    const heights = { head: size('head'), table: size('table'), foot: size('foot'), blocks: t.blocks.map((_, i) => size(`b${i}`)) }
    setPages(paginate(t.blocks, heights, (n) => PAPER.height - (n ? Math.max(pad, 54) : pad) - (t.foot ? RUNNER : bottom)))
  }, [t, pad, bottom, tick])
  useEffect(() => {
    let live = true
    document.fonts?.ready?.then(() => live && setTick((n) => n + 1))
    return () => { live = false }
  }, [])
  useEffect(() => { if (pages) onPages?.(pages.length) }, [pages, onPages])

  const text = { fontFamily: t.font, fontSize: 12, lineHeight: 1.5, color: '#15140F', WebkitFontSmoothing: 'antialiased' }
  const shown = pages || [t.blocks.slice(0, 0)]
  return (
    <div style={{ width: PAPER.width, position: 'relative' }}>
      <div ref={probe} aria-hidden style={{ ...text, position: 'absolute', left: 0, top: 0, width: PAPER.width, height: 0, overflow: 'hidden', visibility: 'hidden' }} onLoadCapture={() => setTick((n) => n + 1)}>
        <div style={{ padding: `0 ${side}px` }}>
          <div data-k="head" style={{ display: 'flow-root' }}>{t.head}</div>
          <div data-k="table">{t.tableHead}</div>
          {t.blocks.map((b, i) => <div key={b.key} data-k={`b${i}`} style={{ display: 'flow-root' }}>{b.node}</div>)}
        </div>
        <div data-k="foot">{t.foot}</div>
      </div>
      {shown.map((blocks, n) => {
        const last = n === shown.length - 1
        return (
          <div key={n} data-page style={{ ...text, width: PAPER.width, height: PAPER.height, background: '#FFFFFF', position: 'relative', overflow: 'hidden', marginTop: n ? gap : 0 }}>
            <div style={{ padding: `${n ? Math.max(pad, 54) : pad}px ${side}px 0` }}>
              {n ? null : <div style={{ display: 'flow-root' }}>{t.head}</div>}
              {blocks.map((b, i) => <div key={b.key} style={{ display: 'flow-root' }}>{b.head && blocks.findIndex((x) => x.head) === i ? t.tableHead : null}{b.node}</div>)}
            </div>
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
              {last && t.foot ? t.foot : null}
              <div style={{ position: t.foot && last ? 'absolute' : 'static', bottom: 0, left: 0, right: 0, padding: `0 ${side}px 18px`, display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#8C8A80' }}>
                <span>{t.runner}</span><span>{shown.length > 1 ? `${n + 1} of ${shown.length}` : ''}</span>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** The paper scaled to fit the space it is given. `pages="first"` crops to the first page (thumbnails). */
export function DocumentPreview({ doc, template, accent, className = '', pages = 'all' }) {
  const box = useRef(null)
  const [scale, setScale] = useState(0)
  const [count, setCount] = useState(1)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return undefined
    const fit = () => setScale(el.clientWidth / PAPER.width)
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const n = pages === 'first' ? 1 : count
  return (
    <div ref={box} className={`overflow-hidden ${className}`} style={{ height: scale ? (PAPER.height * n + 24 * (n - 1)) * scale : undefined, aspectRatio: scale ? undefined : `${PAPER.width} / ${PAPER.height}` }}>
      {scale ? <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: PAPER.width }}><DocumentPaper doc={doc} template={template} accent={accent} onPages={setCount} /></div> : null}
    </div>
  )
}
