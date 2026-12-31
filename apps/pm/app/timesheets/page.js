'use client'

import { useEffect, useState } from 'react'
import { TabsWithActions } from '@webfudge/ui'
import PMPageHeader from '../../components/PMPageHeader'
import ApprovalsTab from '../../components/timesheets/ApprovalsTab'
import ReportTab from '../../components/timesheets/ReportTab'
import WeekTab from '../../components/timesheets/WeekTab'
import { mondayOf } from '../../components/capacity/capacityUtils'
import timesheetService from '../../lib/api/timesheetService'

export default function TimesheetsPage() {
  const [tab, setTab] = useState('week')
  const [initialWeek, setInitialWeek] = useState(null)
  const [isApprover, setIsApprover] = useState(false)
  const [waiting, setWaiting] = useState(0)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const w = params.get('week')
    const t = params.get('tab')
    setInitialWeek(w && /^\d{4}-\d{2}-\d{2}$/.test(w) ? mondayOf(new Date(`${w}T00:00:00`)) : mondayOf())
    if (t === 'approvals' || t === 'report') setTab(t)
    timesheetService
      .getWeek(mondayOf())
      .then(async (r) => {
        if (!r?.canApprove) return
        setIsApprover(true)
        setWaiting((await timesheetService.approvals('submitted')).length)
      })
      .catch(() => {})
  }, [])

  const tabs = [
    { id: 'week', label: 'My timesheet' },
    ...(isApprover ? [{ id: 'approvals', label: 'Approvals', badge: waiting || null }] : []),
    { id: 'report', label: 'Hours report' },
  ]

  return (
    <div className="space-y-4 p-4 md:p-6">
      <PMPageHeader
        title="Timesheets"
        subtitle="Log your week, submit it for approval, report billable hours"
        showBack={false}
        hideBreadcrumb
      />
      <TabsWithActions variant="pill" pillTrack="hug" tabs={tabs} activeTab={tab} onTabChange={setTab} aria-label="Timesheet views" />
      {tab === 'week' && initialWeek ? <WeekTab initialWeek={initialWeek} /> : null}
      {tab === 'approvals' && isApprover ? <ApprovalsTab onChanged={setWaiting} /> : null}
      {tab === 'report' ? <ReportTab isApprover={isApprover} /> : null}
    </div>
  )
}
