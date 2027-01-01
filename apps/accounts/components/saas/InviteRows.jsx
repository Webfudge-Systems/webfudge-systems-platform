'use client'

import { Button, Input, Select } from '@webfudge/ui'
import { Plus, X } from 'lucide-react'

const ROLES = [
  { value: 'member', label: 'Member' },
  { value: 'manager', label: 'Manager' },
  { value: 'admin', label: 'Admin' },
]

export default function InviteRows({ rows, setRows, disabled }) {
  const update = (i, key, value) => setRows((r) => r.map((row, j) => (j === i ? { ...row, [key]: value } : row)))
  return (
    <div className="space-y-2.5">
      {rows.map((row, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input type="email" aria-label={`Teammate ${i + 1} email`} value={row.email} disabled={disabled} onChange={(e) => update(i, 'email', e.target.value)} placeholder="name@company.com" containerClassName="min-w-0 flex-1" />
          <Select aria-label={`Teammate ${i + 1} role`} value={row.role} disabled={disabled} onChange={(v) => update(i, 'role', v)} options={ROLES} allowEmpty={false} containerClassName="w-32 shrink-0" />
          {rows.length > 1 ? (
            <Button variant="ghost" rounded="pill" className="!w-10 shrink-0 !px-0" disabled={disabled} onClick={() => setRows((r) => r.filter((_, j) => j !== i))} aria-label={`Remove teammate ${i + 1}`}>
              <X className="h-4 w-4" aria-hidden />
            </Button>
          ) : null}
        </div>
      ))}
      {rows.length < 10 ? (
        <Button variant="ghost" size="sm" rounded="pill" className="gap-1.5" disabled={disabled} onClick={() => setRows((r) => [...r, { email: '', role: 'member' }])}>
          <Plus className="h-4 w-4" aria-hidden /> Add another
        </Button>
      ) : null}
    </div>
  )
}
