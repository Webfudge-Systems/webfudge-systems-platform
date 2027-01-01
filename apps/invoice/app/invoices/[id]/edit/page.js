'use client'

import { useParams } from 'next/navigation'
import { InvoiceEditorPage } from '@webfudge/ui'
import InvoicePageHeader from '../../../../components/InvoicePageHeader'
import { billingService } from '../../../../lib/billing'

const CRUMBS = [{ label: 'Invoices', href: '/invoices' }]

export default function EditInvoicePage() {
  const { id } = useParams()
  return <InvoiceEditorPage Header={InvoicePageHeader} breadcrumb={CRUMBS} service={billingService} base="/invoices" id={id} />
}
