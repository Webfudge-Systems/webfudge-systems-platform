'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowUpRight, Copy, Download, Mail, Wallet } from 'lucide-react'
import { INVOICE_KINDS, INVOICE_STATUS, PaymentModal, SendInvoiceModal, billingDate, downloadDocumentPdf, draftFromInvoice, draftToDoc, dueNote, sendInvoiceWithPdf } from '@webfudge/ui'
import { billingService } from '../lib/billing'
import { isLate, isOpen, shortMoney, statusOf, whoOf } from '../lib/format'
import { invoiceCan } from '../lib/roles'
import { useInvoiceRole } from '../lib/useInvoiceRole'
import { MoneyCell, NameCell, RowMenu, StatusBadge, TextCell, useSaid } from './shared'

/**
 * The invoice table and everything you can do from a row, the same on Home and Invoices.
 * Put `dialogs` on the page; `remind(invoice)` opens the reminder from anywhere.
 */
export function useInvoiceList({ reload }) {
  const router = useRouter()
  const { role } = useInvoiceRole()
  const [dialog, setDialog] = useState({ kind: null, invoice: null })
  const [note, say] = useSaid()
  const close = () => setDialog((d) => ({ ...d, kind: null }))
  const canWrite = invoiceCan(role, 'invoices')
  const canPay = invoiceCan(role, 'payments')

  const columns = useMemo(() => {
    const act = (fn) => async () => { try { await fn() } catch (e) { say(e) } }
    const download = async (i) => {
      const { data } = await billingService.settings()
      const draft = draftFromInvoice(i, data)
      await downloadDocumentPdf({ doc: draftToDoc(draft, data), template: draft.template, accent: draft.accent })
    }
    return [
      { key: 'invoiceNumber', label: 'Invoice', fixed: true, width: 280, minWidth: 200, render: (_, i) => <NameCell title={whoOf(i)} subtitle={i.invoiceNumber} /> },
      { key: 'invoiceDate', label: 'Date', width: 140, render: (v) => <TextCell>{billingDate(v)}</TextCell> },
      {
        key: 'dueDate', label: 'Due', width: 160,
        render: (v, i) => (
          <div className="whitespace-nowrap">
            <p className="text-sm text-ink-2">{billingDate(v) || 'No date'}</p>
            {isOpen(i) && dueNote(i) ? <p className={`text-xs ${isLate(i) ? 'font-medium text-rose-ink' : 'text-ink-2'}`}>{dueNote(i)}</p> : null}
          </div>
        ),
      },
      { key: 'total', label: 'Total', width: 150, sortValue: (i) => Number(i.total) || 0, render: (v, i) => <MoneyCell>{shortMoney(v, i.currency)}</MoneyCell> },
      { key: 'balanceDue', label: 'To pay', width: 150, sortValue: (i) => (isOpen(i) ? Number(i.balanceDue) : 0), render: (v, i) => <MoneyCell strong={isOpen(i)}>{isOpen(i) ? shortMoney(v, i.currency) : i.status === 'PAID' ? 'Nothing' : ''}</MoneyCell> },
      { key: 'status', label: 'Status', width: 150, sortValue: (i) => INVOICE_STATUS[statusOf(i)]?.[0] || statusOf(i), render: (_, i) => <StatusBadge status={statusOf(i)} /> },
      { key: 'customer', label: 'Customer', width: 200, hidden: true, sortValue: whoOf, render: (_, i) => <span className="block truncate text-sm text-ink-2">{whoOf(i)}</span> },
      { key: 'billToEmail', label: 'Email', width: 220, hidden: true, render: (v) => <span className="block truncate text-sm text-ink-2" title={v || undefined}>{v || 'Not added'}</span> },
      { key: 'documentType', label: 'Type', width: 160, hidden: true, sortValue: (i) => INVOICE_KINDS[i.documentType || 'INVOICE'], render: (v) => <TextCell>{INVOICE_KINDS[v || 'INVOICE'] || v}</TextCell> },
      {
        key: 'actions', label: '', width: 90,
        render: (_, i) => (
          <RowMenu
            label={`More for ${i.invoiceNumber}`}
            items={[
              { label: 'Open', icon: ArrowUpRight, onClick: () => router.push(`/invoices/${i.id}`) },
              canPay && isOpen(i) && { label: 'Record payment', icon: Wallet, onClick: () => setDialog({ kind: 'pay', invoice: i }) },
              canWrite && isOpen(i) && { label: 'Send a reminder', icon: Mail, onClick: () => setDialog({ kind: 'remind', invoice: i }) },
              { label: 'Download PDF', icon: Download, onClick: act(() => download(i)) },
              canWrite && { label: 'Duplicate', icon: Copy, onClick: act(async () => { const c = await billingService.duplicateInvoice(i.id); router.push(`/invoices/${c.id}`) }) },
            ]}
          />
        ),
      },
    ]
  }, [router, canPay, canWrite, say])

  const { kind, invoice } = dialog
  const dialogs = (
    <>
      {note}
      {invoice ? (
        <>
          <PaymentModal isOpen={kind === 'pay'} onClose={close} invoice={invoice} onSave={async (body) => { await billingService.addPayment(invoice.id, body); say('Payment saved.'); reload() }} />
          <SendInvoiceModal
            isOpen={kind === 'remind'} onClose={close} invoice={invoice} reminder
            onSend={async (mail) => { const { data } = await billingService.settings(); say(await sendInvoiceWithPdf(billingService, invoice, data, mail)); reload() }}
          />
        </>
      ) : null}
    </>
  )
  return { columns, dialogs, canWrite, canPay, remind: (i) => setDialog({ kind: 'remind', invoice: i }), open: (i) => router.push(`/invoices/${i.id}`) }
}
