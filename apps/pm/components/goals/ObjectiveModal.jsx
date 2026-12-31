'use client'

import { useState } from 'react'
import { Button, InlineNotice, Input, Modal, Select, Textarea } from '@webfudge/ui'
import goalService from '../../lib/api/goalService'
import { currentQuarter, userOptions } from './goalUi'
import useSave from '../useSave'

export default function ObjectiveModal({ objective, users, onClose, onSaved }) {
  const [d, setD] = useState(() => ({
    title: objective?.title || '',
    description: objective?.description || '',
    periodLabel: objective?.periodLabel ?? currentQuarter(),
    startDate: objective?.startDate || '',
    endDate: objective?.endDate || '',
    ownerId: objective?.owner?.id ? String(objective.owner.id) : '',
    visibility: objective?.visibility || 'organization',
    status: objective?.status || 'active',
  }))
  const { saving, error, save } = useSave(onSaved)
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }))

  const submit = (e) => {
    e.preventDefault()
    const data = {
      ...d,
      // A new objective without an owner belongs to whoever creates it.
      ownerId: d.ownerId ? Number(d.ownerId) : objective ? null : undefined,
      startDate: d.startDate || null,
      endDate: d.endDate || null,
    }
    save(() => (objective ? goalService.updateObjective(objective.id, data) : goalService.createObjective(data)))
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      title={objective ? 'Edit objective' : 'New objective'}
      description={objective ? null : 'What you want to achieve. You add the numbers that prove it next.'}
    >
      <form onSubmit={submit} className="space-y-4">
        <Input
          label="Objective"
          aria-label="Objective"
          value={d.title}
          onChange={(e) => set('title', e.target.value)}
          placeholder="Launch the new website"
          maxLength={200}
          autoFocus
        />
        <Textarea
          label="Why it matters (optional)"
          aria-label="Why it matters"
          rows={2}
          value={d.description}
          onChange={(e) => set('description', e.target.value)}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Owner"
            value={d.ownerId}
            onChange={(v) => set('ownerId', v)}
            placeholder={objective ? 'Nobody' : 'Me'}
            options={userOptions(users)}
          />
          <Select
            label="Who can see it"
            allowEmpty={false}
            value={d.visibility}
            onChange={(v) => set('visibility', v)}
            options={[
              { value: 'organization', label: 'Everyone' },
              { value: 'private', label: 'Owner and admins' },
            ]}
          />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input label="Period" aria-label="Period" value={d.periodLabel} onChange={(e) => set('periodLabel', e.target.value)} placeholder="Q4 2026" maxLength={60} />
          <Input label="Starts (optional)" aria-label="Starts" type="date" value={d.startDate} onChange={(e) => set('startDate', e.target.value)} />
          <Input label="Ends (optional)" aria-label="Ends" type="date" value={d.endDate} min={d.startDate || undefined} onChange={(e) => set('endDate', e.target.value)} />
        </div>
        {objective ? (
          <Select
            label="Status"
            containerClassName="sm:w-1/2 sm:pr-2"
            allowEmpty={false}
            value={d.status}
            onChange={(v) => set('status', v)}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'completed', label: 'Completed' },
              { value: 'archived', label: 'Archived' },
            ]}
          />
        ) : null}
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        <Modal.Footer>
          <Button type="button" variant="outline" rounded="pill" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" rounded="pill" loading={saving} disabled={!d.title.trim()}>
            {objective ? 'Save' : 'Create objective'}
          </Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}
