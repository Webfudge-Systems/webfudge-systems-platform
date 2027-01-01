'use client'

import { useMemo } from 'react'
import { useParams } from 'next/navigation'
import { InvoiceDetailPage } from '@webfudge/ui'
import InvoicePageHeader from '../../../components/InvoicePageHeader'
import { billingService } from '../../../lib/billing'
import { invoiceCan } from '../../../lib/roles'
import { useInvoiceRole } from '../../../lib/useInvoiceRole'

const CRUMBS = [{ label: 'Invoices', href: '/invoices' }]

export default function InvoicePage() {
  const { id } = useParams()
  const { role } = useInvoiceRole()
  const can = useMemo(() => ({ write: invoiceCan(role, 'invoices'), pay: invoiceCan(role, 'payments'), manage: invoiceCan(role, 'invoices') }), [role])
  return <InvoiceDetailPage Header={InvoicePageHeader} breadcrumb={CRUMBS} service={billingService} id={id} base="/invoices" can={can} />
}
