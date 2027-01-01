'use client'

import { useState, useEffect, useCallback } from 'react'
import { fetchManagerDashboardData } from '../../../lib/api/dashboardDataService'
import TeamPulseWidget from '../manager/TeamPulseWidget'
import TeamPerformanceWidget from '../TeamPerformanceWidget'
import TeamTaskDistributionWidget from '../manager/TeamTaskDistributionWidget'
import LeadAssignmentWidget from '../manager/LeadAssignmentWidget'
import TeamActivityFeedWidget from '../manager/TeamActivityFeedWidget'
import UpcomingMeetingsWidget from '../UpcomingMeetingsWidget'
import LeadsAssignedWidget from '../manager/LeadsAssignedWidget'
import LeadSlaWidget from '../LeadSlaWidget'

const REFRESH_MS = 120000

export default function ManagerDashboardView({ canViewLeads, canViewMeetings }) {
  const [data, setData] = useState(null)

  const load = useCallback(async () => {
    setData(await fetchManagerDashboardData())
  }, [])

  // One fetch feeds every team card; later refreshes swap the numbers in without a loading state.
  useEffect(() => {
    load()
    const interval = setInterval(load, REFRESH_MS)
    return () => clearInterval(interval)
  }, [load])

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <TeamPulseWidget data={data} className="xl:col-span-4" />
        <TeamPerformanceWidget data={data} className="xl:col-span-8" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <TeamTaskDistributionWidget data={data} className={canViewLeads ? 'xl:col-span-7' : 'xl:col-span-12'} />
        {canViewLeads ? <LeadAssignmentWidget data={data} className="xl:col-span-5" /> : null}
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-3">
        <TeamActivityFeedWidget />
        {canViewLeads ? <LeadsAssignedWidget /> : null}
        <div className="space-y-6">
          {canViewLeads ? <LeadSlaWidget /> : null}
          {canViewMeetings ? <UpcomingMeetingsWidget /> : null}
        </div>
      </div>
    </div>
  )
}
