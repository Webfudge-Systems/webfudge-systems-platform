'use client'

import { useState } from 'react'
import { Download, Palette } from 'lucide-react'
import { Badge } from '../Badge'
import { Button } from '../Button'
import { Card } from '../Card'
import { InlineNotice } from '../InlineNotice'
import { downloadDocumentPdf } from './downloadPdf'
import { PreviewPanel } from './BillingEditor'
import { Fact, MoreMenu } from './parts'
import { TemplateModal } from './TemplatePicker'

/**
 * One invoice, quote or proposal: the facts and what to do next on the left, the document itself on the right.
 *
 * - status: [label, Badge variant]; note: short words beside it ("3 days late")
 * - facts: [{ label, value, tone }], empty ones are dropped
 * - primary / secondary: buttons for the header; menu: [{ label, icon, onClick, danger }]
 * - file: { url } for an uploaded PDF, shown and downloaded as it is
 */
export function BillingDetail({ Header, header, doc, template, accent, status, note, noteTone, facts, primary, secondary, menu = [], canEdit, canSaveDefault, onDesign, file, message, children }) {
  const [designing, setDesigning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const download = async () => {
    setError('')
    if (file) return window.open(file.url, '_blank', 'noopener,noreferrer')
    setBusy(true)
    try { await downloadDocumentPdf({ doc, template, accent }) } catch { setError('Could not make the PDF. Please try again.') } finally { setBusy(false) }
    return undefined
  }
  const shown = facts.filter((f) => f && f.value)
  return (
    <div className="space-y-6 p-4 md:p-6">
      <Header
        {...header}
        actions={<>
          <Button variant="secondary" rounded="pill" loading={busy} onClick={download}><Download className="mr-1.5 h-4 w-4" aria-hidden />Download PDF</Button>
          {secondary}
          {primary}
          <MoreMenu items={[canEdit && !file && { label: 'Change design', icon: Palette, onClick: () => setDesigning(true) }, ...menu]} />
        </>}
      />
      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
      {message}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card>
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge variant={status[1]}>{status[0]}</Badge>
              {note ? <span className={noteTone === 'bad' ? 'text-[13px] font-medium text-rose-ink' : 'text-[13px] text-ink-2'}>{note}</span> : null}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">{shown.map((f) => <Fact key={f.label} {...f} />)}</div>
          </Card>
          {children}
        </div>
        <div className="lg:sticky lg:top-20">
          {file ? (
            <PreviewPanel title="Uploaded PDF"><iframe src={file.url} title="Uploaded PDF" className="h-[70vh] w-full rounded-lg bg-white" /></PreviewPanel>
          ) : (
            <PreviewPanel title="Document" doc={doc} template={template} accent={accent} onDesign={canEdit ? () => setDesigning(true) : undefined} />
          )}
        </div>
      </div>
      {file ? null : <TemplateModal isOpen={designing} onClose={() => setDesigning(false)} doc={doc} template={template} accent={accent} canSaveDefault={canSaveDefault} onApply={onDesign} />}
    </div>
  )
}
