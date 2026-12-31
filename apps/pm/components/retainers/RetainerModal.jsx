'use client'

import { useState } from 'react'
import { Button, Checkbox, InlineNotice, Input, Modal, Select } from '@webfudge/ui'
import strapiClient from '../../lib/strapiClient'
import { userOptions } from '../shared'
import useSave from '../useSave'
import { monthKey } from './retainerUi'

export default function RetainerModal({ retainer, clients, projects, users, onClose, onSaved }) {
  const [d, setD] = useState(() => ({
    name: retainer?.name || '',
    clientAccount: retainer?.client ? String(retainer.client.id) : '',
    project: retainer?.project ? String(retainer.project.id) : '',
    unit: retainer?.unit || 'hours',
    monthlyAllowance: retainer ? String(retainer.monthlyAllowance) : '',
    rollover: retainer?.rollover || 'none',
    rolloverCap: retainer?.rolloverCap == null ? '' : String(retainer.rolloverCap),
    startMonth: String(retainer?.startMonth || monthKey()).slice(0, 7),
    endMonth: retainer?.endMonth ? String(retainer.endMonth).slice(0, 7) : '',
    accountManager: retainer?.accountManager ? String(retainer.accountManager.id) : '',
    active: retainer ? retainer.active : true,
  }))
  const { saving, error, save } = useSave(() => onSaved(d.name.trim()))
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }))
  const clientProjects = projects.filter((p) => !d.clientAccount || String(p.clientAccount?.id ?? p.clientAccount) === d.clientAccount)
  const ready = d.name.trim() && (d.clientAccount || d.project) && Number(d.monthlyAllowance) > 0 && d.startMonth

  const submit = (e) => {
    e.preventDefault()
    const data = {
      ...d,
      name: d.name.trim(),
      clientAccount: d.clientAccount || null,
      project: d.project || null,
      accountManager: d.accountManager || null,
      monthlyAllowance: Number(d.monthlyAllowance),
      rolloverCap: d.rolloverCap === '' ? null : Number(d.rolloverCap),
      endMonth: d.endMonth || null,
    }
    save(() => (retainer ? strapiClient.put(`/retainers/${retainer.id}`, { data }) : strapiClient.post('/retainers', { data })))
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      title={retainer ? 'Edit retainer' : 'New retainer'}
      description={retainer ? null : 'What the client pays for each month. Usage is counted for you.'}
    >
      <form onSubmit={submit} className="space-y-4">
        <Input label="Name" aria-label="Name" value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="Social media retainer" maxLength={120} autoFocus />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Client"
            value={d.clientAccount}
            placeholder="Pick a client"
            onChange={(v) => setD((x) => ({ ...x, clientAccount: v, project: '' }))}
            options={clients.map((c) => ({ value: String(c.id), label: c.companyName }))}
          />
          <Select
            label="Project (optional)"
            value={d.project}
            placeholder="All their projects"
            onChange={(v) => set('project', v)}
            options={clientProjects.map((p) => ({ value: String(p.id), label: p.name }))}
          />
          <Select
            label="What to count"
            allowEmpty={false}
            value={d.unit}
            onChange={(v) => set('unit', v)}
            options={[
              { value: 'hours', label: 'Hours from timesheets' },
              { value: 'deliverables', label: 'Completed deliverables' },
            ]}
          />
          <Input
            label={d.unit === 'hours' ? 'Hours each month' : 'Deliverables each month'}
            aria-label="Amount each month"
            type="number"
            min="0"
            step="any"
            value={d.monthlyAllowance}
            onChange={(e) => set('monthlyAllowance', e.target.value)}
            placeholder={d.unit === 'hours' ? '40' : '12'}
          />
          <Select
            label={`Unused ${d.unit}`}
            allowEmpty={false}
            value={d.rollover}
            onChange={(v) => set('rollover', v)}
            options={[
              { value: 'none', label: 'Expire each month' },
              { value: 'carry_forward', label: 'Move to the next month' },
            ]}
          />
          {d.rollover === 'carry_forward' ? (
            <Input
              label="Move at most (optional)"
              aria-label="Move at most"
              type="number"
              min="0"
              step="any"
              value={d.rolloverCap}
              onChange={(e) => set('rolloverCap', e.target.value)}
              placeholder="One month's worth"
            />
          ) : null}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="First month" aria-label="First month" type="month" value={d.startMonth} onChange={(e) => set('startMonth', e.target.value)} />
          <Input label="Last month (optional)" aria-label="Last month" type="month" min={d.startMonth || undefined} value={d.endMonth} onChange={(e) => set('endMonth', e.target.value)} />
        </div>
        <Select
          label="Account manager, told at 80% and 100%"
          value={d.accountManager}
          placeholder="Nobody"
          onChange={(v) => set('accountManager', v)}
          options={userOptions(users)}
        />
        {retainer ? <Checkbox label="Active (untick to pause counting and alerts)" checked={d.active} onChange={(v) => set('active', v)} /> : null}
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        <Modal.Footer>
          <Button type="button" variant="outline" rounded="pill" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" rounded="pill" loading={saving} disabled={!ready}>
            {retainer ? 'Save' : 'Add retainer'}
          </Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}
