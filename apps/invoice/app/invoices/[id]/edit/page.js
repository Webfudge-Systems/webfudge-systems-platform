'use client'

import { useParams } from 'next/navigation'
import InvoiceForm from '../../../../components/InvoiceForm'
import { Loading, Notice, Page } from '../../../../components/shared'
import { invoicesApi } from '../../../../lib/api'
import { useApi } from '../../../../lib/useApi'

export default function EditInvoicePage() {
  const { id } = useParams()
  const { data, error } = useApi(() => invoicesApi.get(id), [id])
  const inv = data?.data
  return (
    <Page title={inv ? `Edit ${inv.invoiceNumber}` : 'Edit invoice'} breadcrumb={[{ label: 'Invoices', href: '/invoices' }, { label: inv?.invoiceNumber || 'Edit' }]} showBack>
      <Notice error={error} />
      {!inv && !error && <Loading />}
      {inv && <InvoiceForm invoice={inv} />}
    </Page>
  )
}
