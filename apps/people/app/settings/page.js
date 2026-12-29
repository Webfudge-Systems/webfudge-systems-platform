'use client'

import { useState } from 'react'
import { Button, Card } from '@webfudge/ui'
import { Form } from '../../components/form'
import { Loading, Notice } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { useAction, useLoad } from '../../lib/useLoad'

const here = () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) { reject(new Error('This browser cannot share a location.')); return }
  navigator.geolocation.getCurrentPosition((p) => resolve({ lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) }), () => reject(new Error('Allow location access, or type the numbers.')), { enableHighAccuracy: true, timeout: 15000 })
})

function UseHere({ setValues }) {
  const { busy, error, run } = useAction()
  return <div className="space-y-2"><Button type="button" size="sm" variant="secondary" rounded="pill" disabled={Boolean(busy)} onClick={() => run('here', async () => { const p = await here(); setValues((v) => ({ ...v, ...p })) })}>{busy ? 'Finding…' : 'Use where I am now'}</Button><Notice error={error} /></div>
}

export default function WorkWeekPage() {
  const { data, error } = useLoad(() => peopleApi.settings.get(), [])
  const [saved, setSaved] = useState('')
  if (!data) return error ? <Notice error={error} /> : <Loading />
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card title="Work week" subtitle="Used for everyone without a shift of their own.">
        <Form initial={data} fields={[{ name: 'weeklyOffs', label: 'Days off', type: 'weekdays' }, { name: 'hoursPerDay', label: 'Hours in a work day', type: 'number', min: 1, max: 24, step: '0.5', required: true }]} onSubmit={peopleApi.settings.save} onDone={() => setSaved('week')} />
        {saved === 'week' ? <Notice tone="success" className="mt-4">Saved.</Notice> : null}
      </Card>
      <Card title="Check in at the office" subtitle="When this is on, people can check in only near the office. Others send a request.">
        <Form initial={data.geofence}
          fields={[{ name: 'enabled', label: 'Check the location', type: 'checkbox' }, { name: 'lat', label: 'Latitude', type: 'number', step: 'any' }, { name: 'lng', label: 'Longitude', type: 'number', step: 'any' }, { name: 'radius', label: 'Distance allowed (metres)', type: 'number', min: 20 }]}
          onSubmit={(geofence) => peopleApi.settings.save({ geofence })} onDone={() => setSaved('geo')}>
          {(_, setValues) => <UseHere setValues={setValues} />}
        </Form>
        {saved === 'geo' ? <Notice tone="success" className="mt-4">Saved.</Notice> : null}
      </Card>
    </div>
  )
}
