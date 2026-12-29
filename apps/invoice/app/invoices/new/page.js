'use client'

import InvoiceForm from '../../../components/InvoiceForm'
import { Page } from '../../../components/shared'

export default function NewInvoicePage() {
  return (
    <Page title="New invoice" subtitle="Numbers, tax and totals are worked out for you." breadcrumb={[{ label: 'Invoices', href: '/invoices' }, { label: 'New' }]} showBack>
      <InvoiceForm />
    </Page>
  )
}
