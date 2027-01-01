'use client'

import { useState } from 'react'
import { ChevronDown, Download, FileSpreadsheet, FileText, Table2 } from 'lucide-react'
import { authService } from '@webfudge/auth'
import { MoreMenu } from '../Billing/parts'
import { Card } from '../Card'
import { InlineNotice } from '../InlineNotice'
import { Input } from '../Input'
import { SegmentedControl } from '../SegmentedControl'
import { downloadReport } from './exportReport'
import { REPORT_PRESETS } from './range'

const FORMATS = [
  { format: 'pdf', label: 'PDF', hint: 'To share or print', icon: FileText },
  { format: 'xlsx', label: 'Excel', hint: 'A sheet for each table', icon: FileSpreadsheet },
  { format: 'csv', label: 'CSV', hint: 'Plain rows, opens anywhere', icon: Table2 },
]

/** The Export button of a report page. `report()` returns the report described in exportReport.js. */
export function ExportMenu({ report, disabled = false }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async (format) => {
    setBusy(true)
    setError('')
    try {
      await downloadReport({ company: authService.getCurrentOrg()?.name, ...report() }, format)
    } catch (e) {
      console.error(e)
      setError('The file could not be made. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <MoreMenu
        label="Export this report"
        loading={busy}
        disabled={disabled}
        trigger={<><Download className="mr-2 h-4 w-4" aria-hidden />Export<ChevronDown className="ml-1.5 h-3.5 w-3.5" aria-hidden /></>}
        items={FORMATS.map(({ format, ...item }) => ({ ...item, onClick: () => save(format) }))}
      />
      {error ? <InlineNotice floating tone="error">{error}</InlineNotice> : null}
    </>
  )
}

/**
 * The bar on top of every report page: the period on the left, filters as children, Export on the right.
 * `range` comes from `useReportRange`.
 */
export function ReportToolbar({ range, report, ready = true, children }) {
  return (
    <Card padding={false} className="p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
        <SegmentedControl aria-label="Period" options={REPORT_PRESETS} value={range.preset} onChange={(preset) => range.set({ preset })} />
        {range.preset === 'custom' ? (
          <div className="fudge-rise flex items-center gap-2">
            <Input type="date" aria-label="From" containerClassName="w-40" value={range.from} max={range.to || undefined} onChange={(e) => e.target.value && range.set({ from: e.target.value })} />
            <span className="text-xs text-ink-2">to</span>
            <Input type="date" aria-label="To" containerClassName="w-40" value={range.to} min={range.from || undefined} onChange={(e) => e.target.value && range.set({ to: e.target.value })} />
          </div>
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {children}
          {report ? <ExportMenu report={report} disabled={!ready} /> : null}
        </div>
      </div>
    </Card>
  )
}
