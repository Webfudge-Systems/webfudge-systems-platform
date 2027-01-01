'use client'

import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { clsx } from 'clsx'
import { Button } from '../Button'
import { Checkbox } from '../Checkbox'
import { Modal } from '../Modal'
import { ACCENTS } from './billing'
import { DocumentPreview } from './DocumentPaper'
import { TEMPLATES } from './templates'

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase()

/** Thumbnails of the real document in every design, and the colour dots under them. */
export function TemplateGrid({ doc, template, accent, onChange, className }) {
  return (
    <div className={clsx('space-y-5', className)}>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5" role="radiogroup" aria-label="Design">
        {Object.entries(TEMPLATES).map(([key, t]) => {
          const on = key === template
          return (
            <button key={key} type="button" role="radio" aria-checked={on} onClick={() => onChange({ template: key, accent })} className="fudge-press group text-left focus:outline-none">
              <span className={clsx('relative block overflow-hidden rounded-ctl bg-white ring-1 transition-shadow duration-200 group-focus-visible:ring-2 group-focus-visible:ring-accent/60', on ? '!ring-2 ring-accent' : 'ring-line group-hover:ring-ink-3')}>
                <DocumentPreview doc={doc} template={key} accent={accent} pages="first" className="pointer-events-none" />
                {on ? <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-accent text-white"><Check className="h-3.5 w-3.5" aria-hidden /></span> : null}
              </span>
              <span className="mt-2 block text-[13px] font-semibold text-ink">{t.label}</span>
              <span className="block text-xs text-ink-2">{t.hint}</span>
            </button>
          )
        })}
      </div>
      <AccentDots value={accent} onChange={(c) => onChange({ template, accent: c })} />
    </div>
  )
}

/** Ready colours, and a last dot for the business's own. */
export function AccentDots({ value, onChange }) {
  const own = !ACCENTS.some((c) => same(c, value))
  return (
    <div className="flex items-center gap-2.5" role="radiogroup" aria-label="Colour">
      <span className="mr-1 text-xs font-medium text-ink-2">Colour</span>
      {ACCENTS.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={same(c, value)} aria-label={`Colour ${c}`} onClick={() => onChange(c)} style={{ background: c }} className={clsx('fudge-press h-7 w-7 rounded-full ring-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink', same(c, value) && 'ring-2 ring-ink')} />
      ))}
      <label className={clsx('relative h-7 w-7 cursor-pointer overflow-hidden rounded-full border border-line ring-offset-2 focus-within:ring-2 focus-within:ring-ink', own && 'ring-2 ring-ink')} title="Your own colour" style={{ background: own ? value : 'conic-gradient(#e5484d, #f5a623, #46a758, #0091ff, #8e4ec6, #e5484d)' }}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} aria-label="Your own colour" className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  )
}

/** Choosing a design for one document, with the option to use it for every new one. */
export function TemplateModal({ isOpen, onClose, doc, template, accent, canSaveDefault, onApply }) {
  const [pick, setPick] = useState({ template, accent })
  const [asDefault, setAsDefault] = useState(false)
  const [saving, setSaving] = useState(false)
  useEffect(() => { if (isOpen) { setPick({ template, accent }); setAsDefault(false) } }, [isOpen, template, accent])
  const apply = async () => {
    setSaving(true)
    try { await onApply(pick, asDefault); onClose() } finally { setSaving(false) }
  }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Choose a design" subtitle="Shown with this document, as it will print." size="full">
      <TemplateGrid doc={doc} {...pick} onChange={setPick} />
      <Modal.Footer>
        {canSaveDefault ? <Checkbox label="Use for all new invoices and quotes" checked={asDefault} onChange={setAsDefault} containerClassName="mr-auto self-center" /> : null}
        <Button variant="secondary" rounded="pill" onClick={onClose}>Cancel</Button>
        <Button rounded="pill" loading={saving} onClick={apply}>Use this design</Button>
      </Modal.Footer>
    </Modal>
  )
}
