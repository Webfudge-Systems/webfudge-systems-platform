'use client'

import { Button, Card, EmptyState } from '@webfudge/ui'
import { peopleApi } from '../lib/api'
import { hours, time } from '../lib/format'
import { useAction } from '../lib/useLoad'
import { Notice } from './shared'

/** The browser's position, asked for only when HR turned the office location check on. */
function position() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('This browser cannot share a location. Send an attendance request instead.')); return }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => reject(new Error('Allow location access in the browser to check in.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    )
  })
}

export default function CheckInCard({ today, onDone }) {
  const { busy, error, run } = useAction(onDone)
  if (!today) return <Card title="Attendance"><EmptyState className="!py-6" title="No employee record yet" description="Ask HR to add you to Fudge People to check in." /></Card>
  const { row, shift, needsLocation } = today
  const isIn = Boolean(row?.checkIn && !row.checkOut)
  const done = Boolean(row?.checkOut)
  const act = (fn) => run('go', async () => fn(needsLocation ? await position() : {}))
  return (
    <Card title="Attendance" subtitle={shift ? `${shift.name}, ${shift.startTime.slice(0, 5)} to ${shift.endTime.slice(0, 5)}` : 'Your day at work.'}>
      <p className="text-[28px] font-semibold tracking-tight text-ink">{done ? hours(row.workedMinutes) : isIn ? `In since ${time(row.checkIn)}` : 'Not checked in'}</p>
      <p className="mt-1 text-sm text-ink-2">{done ? `${time(row.checkIn)} to ${time(row.checkOut)}` : isIn ? (row.late ? 'Checked in late today.' : 'Have a good day.') : needsLocation ? 'Check in works at the office.' : 'Check in when you start.'}</p>
      <Notice error={error} className="mt-3" />
      {done ? null : <Button loading={Boolean(busy)} rounded="pill" className="mt-4" disabled={Boolean(busy)} onClick={() => act(isIn ? peopleApi.attendance.checkOut : peopleApi.attendance.checkIn)}>{busy ? 'Saving…' : isIn ? 'Check out' : 'Check in'}</Button>}
    </Card>
  )
}
