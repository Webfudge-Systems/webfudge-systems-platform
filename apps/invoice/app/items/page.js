'use client'

import ResourcePage from '../../components/ResourcePage'
import { itemsApi } from '../../lib/api'
import { money } from '../../lib/format'

const columns = [
  { key: 'name', label: 'Item', render: (r) => <span className="font-medium">{r.name}</span> },
  { key: 'type', label: 'Type' },
  { key: 'hsnSac', label: 'HSN/SAC' },
  { key: 'rate', label: 'Rate', align: 'right', render: (r) => money(r.rate) },
  { key: 'taxRate', label: 'Tax', align: 'right', render: (r) => `${Number(r.taxRate || 0)}%` },
]
const fields = [
  { key: 'name', label: 'Name', wide: true },
  { key: 'type', label: 'Type', type: 'select', options: ['SERVICE', 'PRODUCT'] }, { key: 'sku', label: 'SKU' },
  { key: 'rate', label: 'Rate', type: 'number' }, { key: 'taxRate', label: 'Tax %', type: 'number' },
  { key: 'hsnSac', label: 'HSN / SAC' }, { key: 'unit', label: 'Unit' },
  { key: 'description', label: 'Description', type: 'textarea' },
]

export default function ItemsPage() {
  return <ResourcePage title="Items" subtitle="Products and services you add to invoices." noun="item" api={itemsApi}
    columns={columns} fields={fields} defaults={{ type: 'SERVICE', unit: 'nos', rate: 0, taxRate: 18 }} searchKeys={['name', 'sku', 'hsnSac']} />
}
