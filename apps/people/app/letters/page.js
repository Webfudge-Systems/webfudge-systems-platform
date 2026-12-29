'use client'

import { useState } from 'react'
import { Button } from '@webfudge/ui'
import { Mail } from 'lucide-react'
import { LetterView } from '../../components/Profile'
import RecordList from '../../components/RecordList'
import { NameCell, Notice, PersonCell, screen } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { LETTER_TYPE, labelOf } from '../../lib/constants'
import { longDate, today } from '../../lib/format'
import { useAction } from '../../lib/useLoad'

/** Fills in the text from the employee's record; HR edits it before issuing. */
function DraftButton({ values, setValues }) {
  const { busy, error, run } = useAction()
  const fill = () => run('draft', async () => { const d = await peopleApi.letters.draft({ employee: values.employee, type: values.type }); setValues((v) => ({ ...v, ...d })) })
  return <div className="space-y-2"><Button type="button" size="sm" variant="secondary" rounded="pill" disabled={!values.employee || Boolean(busy)} onClick={fill}>{busy ? 'Writing…' : 'Fill in a standard letter'}</Button><Notice error={error} /></div>
}

function Letters() {
  const [reading, setReading] = useState(null)
  return (
    <>
      <RecordList
        page={{ title: 'Letters', subtitle: 'Offer, appointment, experience and other letters.', breadcrumb: [{ label: 'People' }, { label: 'Letters' }] }}
        api={peopleApi.letters} noun="letter" addLabel="Issue letter" editable icon={Mail} onRowClick={setReading}
        emptyTitle="No letters yet" emptyText="Issue one from a standard text and the person finds it on their profile."
        columns={[{ key: 'employee', title: 'Person', render: (e) => <PersonCell person={e} /> }, { key: 'title', title: 'Letter', render: (t, l) => <NameCell title={t} subtitle={labelOf(LETTER_TYPE, l.type)} /> }, { key: 'issuedOn', title: 'Issued', render: longDate }]}
        fields={[
          { name: 'employee', label: 'Person', type: 'person', required: true },
          { name: 'type', label: 'Type', type: 'select', options: LETTER_TYPE, default: 'offer' },
          { name: 'title', label: 'Title', required: true },
          { name: 'issuedOn', label: 'Date', type: 'date', default: today() },
          { name: 'body', label: 'Text', type: 'textarea', rows: 12, required: true },
        ]}
        formChildren={(values, setValues) => <DraftButton values={values} setValues={setValues} />}
      />
      <LetterView letter={reading} onClose={() => setReading(null)} />
    </>
  )
}

export default screen('hr', 'Letters', Letters)
