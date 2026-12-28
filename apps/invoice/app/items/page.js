'use client'

import ResourcePage from '../../components/ResourcePage'
import { NameCell } from '../../components/shared'
import { itemsApi } from '../../lib/api'
import { money } from '../../lib/format'

const columns = [
  { key: 'name', label: 'Item', render: (_, r) => <NameCell title={r.name} subtitle={r.sku} /> },
  { key: 'type', label: 'Type' },
  { key: 'hsnSac', label: 'HSN/SAC' },
  { key: 'rate', label: 'Rate', render: (v) => <span className="tabular-nums">{money(v)}</span> },
  { key: 'taxRate', label: 'Tax', render: (v) => `${Number(v || 0)}%` },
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
