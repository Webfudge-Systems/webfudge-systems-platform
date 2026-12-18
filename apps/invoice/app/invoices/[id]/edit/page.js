'use client'

import { useParams } from 'next/navigation'
import InvoiceForm from '../../../../components/InvoiceForm'
import { Page, PageHeader, ErrorNote } from '../../../../components/ui'
import { invoicesApi } from '../../../../lib/api'
import { useApi } from '../../../../lib/useApi'

export default function EditInvoicePage() {
  const { id } = useParams()
  const { data, error } = useApi(() => invoicesApi.get(id), [id])
  return (
    <Page>
      <PageHeader title={data?.data ? `Edit ${data.data.invoiceNumber}` : 'Edit invoice'} />
      <ErrorNote error={error} />
      {data?.data && <InvoiceForm invoice={data.data} />}
    </Page>
  )
}
