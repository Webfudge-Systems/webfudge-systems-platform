'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { FormSkeleton, InvoiceEditorPage } from '@webfudge/ui'
import InvoicePageHeader from '../../../components/InvoicePageHeader'
import { billingService } from '../../../lib/billing'

const CRUMBS = [{ label: 'Invoices', href: '/invoices' }]

function NewInvoice() {
  const customerId = useSearchParams().get('customer')
  return <InvoiceEditorPage Header={InvoicePageHeader} breadcrumb={CRUMBS} service={billingService} base="/invoices" customerId={customerId} />
}

export default function NewInvoicePage() {
  return <Suspense fallback={<div className="p-4 md:p-6"><FormSkeleton card /></div>}><NewInvoice /></Suspense>
}
