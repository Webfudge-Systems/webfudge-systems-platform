'use client'

import { ProductCataloguePage } from '@webfudge/ui'
import InvoicePageHeader from '../../components/InvoicePageHeader'
import { productsApi } from '../../lib/api'
import { billingService } from '../../lib/billing'
import { invoiceCan } from '../../lib/roles'
import { useApi } from '../../lib/useApi'
import { useInvoiceRole } from '../../lib/useInvoiceRole'

export default function ItemsPage() {
  const { role } = useInvoiceRole()
  const { data } = useApi(() => billingService.settings(), [])
  const header = {
    title: 'Items',
    subtitle: data?.apps.grow ? 'What you sell and what it costs. The same list as Products in Fudge Grow.' : 'What you sell and what it costs. Invoices fill in from here.',
    breadcrumb: [{ label: 'Items', href: '/items' }],
  }
  // The server lets managers and admins change the list, the same people who see payments.
  return <ProductCataloguePage service={productsApi} Header={InvoicePageHeader} header={header} doc="invoice" canManage={invoiceCan(role, 'payments')} emptyHint="A manager can add the products and services you sell." />
}
