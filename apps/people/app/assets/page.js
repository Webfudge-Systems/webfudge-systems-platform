'use client'

import { Laptop } from 'lucide-react'
import RecordList from '../../components/RecordList'
import { NameCell, PersonCell, StatusBadge, screen } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { ASSET_CATEGORY, ASSET_STATUS, labelOf, statusOptions } from '../../lib/constants'
import { longDate } from '../../lib/format'

const Assets = () => (
  <RecordList
    page={{ title: 'Assets', subtitle: 'Who has which laptop, phone or access card.', breadcrumb: [{ label: 'People' }, { label: 'Assets' }] }}
    api={peopleApi.assets} noun="asset" addLabel="Add asset" editable icon={Laptop}
    emptyTitle="No assets yet" emptyText="Add equipment and assign it, so nothing is forgotten when someone leaves."
    columns={[
      { key: 'name', title: 'Asset', render: (n, a) => <NameCell title={n} subtitle={labelOf(ASSET_CATEGORY, a.category)} /> },
      { key: 'tag', title: 'Tag or serial', render: (v) => v || '–' },
      { key: 'employee', title: 'With', render: (e) => (e ? <PersonCell person={e} /> : '–') },
      { key: 'assignedOn', title: 'Since', render: longDate },
      { key: 'status', title: 'Status', render: (s) => <StatusBadge status={s} map={ASSET_STATUS} /> },
    ]}
    fields={[
      { name: 'name', label: 'Name', required: true, placeholder: 'MacBook Air M4' },
      { name: 'category', label: 'Type', type: 'select', options: ASSET_CATEGORY, default: 'laptop' },
      { name: 'tag', label: 'Tag or serial number' },
      { name: 'status', label: 'Status', type: 'select', options: statusOptions(ASSET_STATUS), default: 'available' },
      { name: 'employee', label: 'With', type: 'person', placeholder: 'Nobody', show: (v) => v.status === 'assigned' },
      { name: 'assignedOn', label: 'Since', type: 'date', show: (v) => v.status === 'assigned' },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
    ]}
  />
)

export default screen('hr', 'Assets', Assets)
