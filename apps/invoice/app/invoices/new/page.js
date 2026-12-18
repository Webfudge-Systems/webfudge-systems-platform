'use client'

import InvoiceForm from '../../../components/InvoiceForm'
import { Page, PageHeader } from '../../../components/ui'

export default function NewInvoicePage() {
  return (
    <Page>
      <PageHeader title="New invoice" subtitle="Numbers, tax and totals are worked out for you." />
      <InvoiceForm />
    </Page>
  )
}
