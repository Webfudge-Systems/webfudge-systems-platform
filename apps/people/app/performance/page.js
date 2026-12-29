'use client'

import { useState } from 'react'
import { Badge, Button, Card, Modal, TabsWithActions, Textarea } from '@webfudge/ui'
import { Award, Trash2 } from 'lucide-react'
import { Form } from '../../components/form'
import { DataTable, EmptyState, Facts, FormModal, Loading, Notice, Page, PersonCell, RowAction, StatusBadge, screen } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { KUDOS_BADGE, REVIEW_STATUS } from '../../lib/constants'
import { longDate } from '../../lib/format'
import { useAction, useLoad } from '../../lib/useLoad'
import { useViewer } from '../../lib/viewer'

const RATING = [[5, '5, outstanding'], [4, '4, above expectations'], [3, '3, meets expectations'], [2, '2, needs some work'], [1, '1, needs a lot of work']]
const block = (label, text) => (text ? <div><p className="text-xs text-ink-2">{label}</p><p className="mt-1 whitespace-pre-wrap text-sm text-ink">{text}</p></div> : null)

function ReviewBody({ review, onDone, onClose }) {
  const [self, setSelf] = useState(review.selfReview || '')
  const { busy, error, run } = useAction(onDone)
  const write = (submit) => run(submit ? 'send' : 'save', () => peopleApi.reviews.write(review.id, { selfReview: self, submit }))
  return (
    <div className="space-y-5">
      <Facts items={[['Reviewer', review.reviewer?.name], ['Due', longDate(review.dueOn)], ['Rating', review.rating ? RATING.find(([v]) => v === review.rating)?.[1] : null]]} columns="grid-cols-3" />
      {review.canSelf ? (
        <>
          <Textarea label="What went well, what was hard, and what you want next" rows={8} value={self} onChange={(e) => setSelf(e.target.value)} />
          <Notice error={error} />
          <div className="flex justify-end gap-2"><Button variant="secondary" rounded="pill" disabled={Boolean(busy)} onClick={() => write(false)}>Save draft</Button><Button rounded="pill" disabled={Boolean(busy) || !self.trim()} onClick={() => write(true)}>Send to reviewer</Button></div>
        </>
      ) : <>{block('Self review', review.selfReview)}</>}
      {review.canReview ? (
        <Form
          initial={review} submitLabel="Share with them" onCancel={onClose} onDone={onDone}
          fields={[{ name: 'strengths', label: 'What went well', type: 'textarea', rows: 4, required: true }, { name: 'improvements', label: 'What to work on', type: 'textarea', rows: 4 }, { name: 'rating', label: 'Rating', type: 'select', numeric: true, required: true, placeholder: 'Choose a rating', options: RATING, wide: true }]}
          onSubmit={(b) => peopleApi.reviews.write(review.id, { ...b, submit: true })}
        />
      ) : <>{block('What went well', review.strengths)}{block('What to work on', review.improvements)}</>}
      {!review.canSelf && !review.canReview && review.status !== 'shared' ? <Notice>{review.status === 'self' ? 'Waiting for the self review.' : 'Waiting for the reviewer.'}</Notice> : null}
    </div>
  )
}

function Performance() {
  const { me, can } = useViewer()
  const hr = can('hr')
  const [tab, setTab] = useState('reviews')
  const [open, setOpen] = useState(null)
  const [starting, setStarting] = useState(false)
  const [praising, setPraising] = useState(false)
  const reviews = useLoad(() => peopleApi.reviews.list(), [])
  const kudos = useLoad(() => peopleApi.kudos.list(), [])
  const { error, run } = useAction(async () => { await Promise.all([kudos.reload(), reviews.reload()]) })
  const actions = tab === 'reviews' ? (hr ? <Button rounded="pill" onClick={() => setStarting(true)}>Start a review</Button> : null) : me.employeeId ? <Button rounded="pill" onClick={() => setPraising(true)}>Give kudos</Button> : null
  return (
    <Page title="Performance" subtitle="Reviews and thank-yous." breadcrumb={[{ label: 'Performance' }]} actions={actions}>
      <Notice error={error || reviews.error || kudos.error} />
      <TabsWithActions variant="pill" activeTab={tab} onTabChange={setTab} tabs={[{ key: 'reviews', label: 'Reviews', badge: reviews.data?.length }, { key: 'kudos', label: 'Kudos', badge: kudos.data?.length }]} />
      {tab === 'reviews' ? (
        <DataTable rows={reviews.data} loading={reviews.loading} onRowClick={setOpen} columns={[
          { key: 'employee', title: 'Person', render: (e) => <PersonCell person={e} /> },
          { key: 'cycle', title: 'Period' }, { key: 'reviewer', title: 'Reviewer', render: (r) => r?.name || '–' }, { key: 'dueOn', title: 'Due', render: longDate },
          { key: 'rating', title: 'Rating', render: (r) => (r ? `${r} of 5` : '–') },
          { key: 'status', title: 'Status', render: (s, r) => <span className="flex items-center gap-2"><StatusBadge status={s} map={REVIEW_STATUS} />{r.canSelf || r.canReview ? <Badge variant="orange">Your turn</Badge> : null}</span> },
          ...(hr ? [{ key: 'act', title: '', render: (_, r) => <RowAction label="Delete review" icon={Trash2} danger onClick={() => window.confirm(`Delete the review of ${r.employee?.name}?`) && run('delete', () => peopleApi.reviews.remove(r.id))} /> }] : []),
        ]} empty={<EmptyState icon={Award} title="No reviews yet" description={hr ? 'Start one: the person writes first, then their manager.' : 'You will hear when a review starts.'} />} />
      ) : !kudos.data ? <Loading /> : kudos.data.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {kudos.data.map((k) => (
            <Card key={k.id}>
              <div className="flex items-start justify-between gap-3"><PersonCell person={k.employee} />{k.badge ? <Badge variant="success">{k.badge}</Badge> : null}</div>
              <p className="mt-4 text-sm leading-relaxed text-ink">{k.message}</p>
              <div className="mt-3 flex items-center justify-between"><p className="text-xs text-ink-2">From {k.fromEmployee?.name}, {longDate(k.createdAt)}</p>{hr || k.fromEmployee?.id === me.employeeId ? <RowAction label="Delete kudos" icon={Trash2} danger onClick={() => window.confirm('Delete these kudos?') && run('delete', () => peopleApi.kudos.remove(k.id))} /> : null}</div>
            </Card>
          ))}
        </div>
      ) : <Card><EmptyState icon={Award} title="No kudos yet" description="Thank someone and the whole team sees it." /></Card>}
      <Modal isOpen={Boolean(open)} onClose={() => setOpen(null)} title={open ? `${open.employee?.name}, ${open.cycle}` : ''} size="lg">{open ? <ReviewBody review={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); reviews.reload() }} /> : null}</Modal>
      <FormModal open={starting && {}} title="Start a review" submitLabel="Start"
        fields={[{ name: 'employee', label: 'Person', type: 'person', required: true }, { name: 'reviewer', label: 'Reviewer', type: 'person', placeholder: 'Their manager' }, { name: 'cycle', label: 'Period', required: true, placeholder: 'April to September 2026' }, { name: 'dueOn', label: 'Due', type: 'date' }]}
        onClose={() => setStarting(false)} onSubmit={peopleApi.reviews.create} onDone={() => { setStarting(false); reviews.reload() }} />
      <FormModal open={praising && {}} title="Give kudos" submitLabel="Send"
        fields={[{ name: 'employee', label: 'To', type: 'person', required: true, exclude: me.employeeId }, { name: 'badge', label: 'For being a', type: 'select', placeholder: 'Nothing specific', options: KUDOS_BADGE }, { name: 'message', label: 'Message', type: 'textarea', required: true }]}
        onClose={() => setPraising(false)} onSubmit={peopleApi.kudos.create} onDone={() => { setPraising(false); kudos.reload() }} />
    </Page>
  )
}

export default screen('self', 'Performance', Performance)
