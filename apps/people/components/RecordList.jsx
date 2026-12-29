'use client'

import { useState } from 'react'
import { Button } from '@webfudge/ui'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useAction, useLoad } from '../lib/useLoad'
import { DataTable, EmptyState, FormModal, Notice, Page, RowAction, RowActions } from './shared'

/**
 * List with add, edit and delete for one kind of record (assets, letters, holidays, shifts...).
 * With `page` it is a whole screen with its own header; without, it sits inside a tabbed layout.
 */
export default function RecordList({ api, query, columns, fields, noun, addLabel, editable, page, icon, emptyTitle, emptyText, onRowClick, canAdd = true, formChildren, toBody = (b) => b, subtitle }) {
  const { data, error, loading, reload } = useLoad(() => api.list(query), [JSON.stringify(query)])
  const [open, setOpen] = useState(null)
  const { busy, error: actionError, run } = useAction(reload)
  const add = canAdd ? <Button rounded="pill" onClick={() => setOpen({})}><Plus className="mr-2 h-4 w-4" />{addLabel}</Button> : null
  const actions = { key: 'actions', title: '', render: (_, r) => <RowActions>{editable ? <RowAction label={`Edit ${noun}`} icon={Pencil} onClick={() => setOpen(r)} /> : null}<RowAction label={`Delete ${noun}`} icon={Trash2} danger disabled={Boolean(busy)} onClick={() => window.confirm(`Delete this ${noun}?`) && run('delete', () => api.remove(r.id))} /></RowActions> }
  const body = (
    <>
      <Notice error={error || actionError} />
      {!page && data?.length ? <div className="flex justify-end">{add}</div> : null}
      <DataTable rows={data} loading={loading} onRowClick={onRowClick} columns={canAdd ? [...columns, actions] : columns} empty={<EmptyState icon={icon} title={emptyTitle} description={emptyText} action={page ? null : add} />} />
      <FormModal open={open} title={open?.id ? `Edit ${noun}` : addLabel} subtitle={subtitle} fields={typeof fields === 'function' ? fields(open || {}) : fields} submitLabel={open?.id ? 'Save' : addLabel} onClose={() => setOpen(null)} onSubmit={(b) => api.save(open?.id, toBody(b))} onDone={() => { setOpen(null); reload() }}>{formChildren}</FormModal>
    </>
  )
  return page ? <Page {...page} actions={add}>{body}</Page> : body
}
