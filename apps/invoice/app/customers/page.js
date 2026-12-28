'use client'

import ResourcePage from '../../components/ResourcePage'
import { NameCell } from '../../components/shared'
import { customersApi } from '../../lib/api'

const columns = [
  { key: 'name', label: 'Name', render: (_, r) => <NameCell title={r.name || r.company || '—'} subtitle={r.email} /> },
  { key: 'company', label: 'Company' },
  { key: 'phone', label: 'Phone' },
  { key: 'gstin', label: 'GSTIN' },
]
const fields = [
  { key: 'name', label: 'Contact name' }, { key: 'company', label: 'Company' },
  { key: 'email', label: 'Email', type: 'email' }, { key: 'phone', label: 'Phone' },
  { key: 'gstin', label: 'GSTIN' }, { key: 'pan', label: 'PAN' },
  { key: 'billingAddress', label: 'Billing address', type: 'textarea' },
  { key: 'shippingAddress', label: 'Shipping address', type: 'textarea' },
  { key: 'paymentTermsDays', label: 'Payment terms (days)', type: 'number' },
  { key: 'currency', label: 'Currency' },
]

export default function CustomersPage() {
  return <ResourcePage title="Customers" subtitle="People and companies you invoice." noun="customer" api={customersApi}
    columns={columns} fields={fields} defaults={{ currency: 'INR', paymentTermsDays: 15, country: 'India' }} searchKeys={['name', 'company', 'email', 'phone']} />
}
