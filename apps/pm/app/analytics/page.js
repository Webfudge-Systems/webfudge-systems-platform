'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { FolderOpen, Settings2 } from 'lucide-react'
import {
  Button,
  Card,
  Checkbox,
  EmptyState,
  InfoPopover,
  Pagination,
  SegmentedControl,
  Select,
  TableSkeleton,
  usePlanFeature,
} from '@webfudge/ui'
import PMPageHeader from '../../components/PMPageHeader'
import CostRatesModal from '../../components/portfolio/CostRatesModal'
import ProjectsTable from '../../components/portfolio/ProjectsTable'
import RiskRadar from '../../components/portfolio/RiskRadar'
import { LoadError, plural } from '../../components/shared'
import { getPmOrgRoleKind } from '../../lib/pmOrgRoles'
import strapiClient from '../../lib/strapiClient'

const PAGE_SIZE = 10
const RANK = { off_track: 0, at_risk: 1, on_track: 2 }
const HEALTH_FILTERS = [
  { value: '', label: 'All' },
  { value: 'off_track', label: 'Off track' },
  { value: 'at_risk', label: 'At risk' },
  { value: 'on_track', label: 'On track' },
]
const toOptions = (list) => list.map((x) => ({ value: String(x.id), label: x.name }))

function sorter(sort, marginById) {
  if (sort === 'margin') return (a, b) => (marginById?.get(a.id)?.marginPct ?? 999) - (marginById?.get(b.id)?.marginPct ?? 999)
  if (sort === 'burn') return (a, b) => (b.budget?.burn ?? -1) - (a.budget?.burn ?? -1)
  if (sort === 'end') return (a, b) => String(a.endDate || '9').localeCompare(String(b.endDate || '9'))
  if (sort === 'name') return (a, b) => a.name.localeCompare(b.name)
  return (a, b) => RANK[a.health] - RANK[b.health] || b.tasks.overdue - a.tasks.overdue
}

export default function PortfolioPage() {
  const [data, setData] = useState(null)
  const [options, setOptions] = useState({ clients: [], managers: [] })
  const [client, setClient] = useState('')
  const [manager, setManager] = useState('')
  const [health, setHealth] = useState('')
  const [completed, setCompleted] = useState(false)
  const [sort, setSort] = useState('health')
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const latest = useRef(0)
  const status = completed ? 'all' : 'active'
  useEffect(() => setPage(1), [client, manager, health, completed, sort])

  // Margin per project (Business plan; admins + managers)
  const profitPlan = usePlanFeature('pm.profitability')
  const [roleKind, setRoleKind] = useState('member')
  useEffect(() => setRoleKind(getPmOrgRoleKind()), [])
  const showMargin = profitPlan.ready && profitPlan.allowed && roleKind !== 'member'
  const [profit, setProfit] = useState(null)
  const [ratesOpen, setRatesOpen] = useState(false)
  const loadProfit = useCallback(async () => {
    if (!showMargin) return setProfit(null)
    try {
      const res = await strapiClient.get('/profitability/summary', { status })
      setProfit(res?.data || null)
    } catch {
      setProfit(null)
    }
  }, [showMargin, status])
  useEffect(() => {
    loadProfit()
  }, [loadProfit])
  const marginById = useMemo(() => (profit ? new Map(profit.projects.map((m) => [m.id, m])) : null), [profit])

  const load = useCallback(async () => {
    const run = ++latest.current
    setError('')
    try {
      const res = await strapiClient.get('/portfolio', {
        status,
        ...(client ? { clientAccountId: client } : {}),
        ...(manager ? { managerId: manager } : {}),
      })
      if (run !== latest.current) return
      setData(res?.data || { projects: [], summary: {} })
      if (!client && !manager) setOptions({ clients: res?.data?.clients || [], managers: res?.data?.managers || [] })
    } catch (e) {
      if (run !== latest.current) return
      setData(null)
      setError(e?.message || 'Could not load the portfolio')
    }
  }, [status, client, manager])
  useEffect(() => {
    setData(null)
    load()
  }, [load])

  const projects = data?.projects || []
  const rows = useMemo(
    () => (data?.projects || []).filter((p) => !health || p.health === health).sort(sorter(sort, marginById)),
    [data, health, sort, marginById]
  )
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const s = data?.summary || {}
  const attention = (s.atRisk || 0) + (s.offTrack || 0)
  const filtered = Boolean(client || manager || health)
  const none = data && !projects.length && !client && !manager
  // The margin covers every project, so it only stands next to the unfiltered numbers.
  const margin = profit && !client && !manager ? profit : null

  const clear = () => {
    setClient('')
    setManager('')
    setHealth('')
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <PMPageHeader title="Portfolio" subtitle="How every project is doing, with the ones that need you first" showBack={false} hideBreadcrumb />

      {none ? null : (
        <Card className="rounded-card !p-3 shadow-card">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="max-w-full overflow-x-auto">
              <SegmentedControl
                size="sm"
                aria-label="Project health"
                value={health}
                onChange={setHealth}
                pillClassName="bg-ink"
                className="whitespace-nowrap"
                options={HEALTH_FILTERS.map((h) => ({
                  ...h,
                  count: data ? projects.filter((p) => !h.value || p.health === h.value).length : undefined,
                }))}
              />
            </div>
            <InfoPopover label="How health is worked out">
              <p>
                <span className="font-medium text-rose-ink">Off track</span>: past the end date, 3 or more overdue tasks, over 30% behind schedule, or over
                budget.
              </p>
              <p className="mt-2">
                <span className="font-medium text-sand-ink">At risk</span>: any overdue task, over 15% behind, or a budget that is running out too fast.
              </p>
              {marginById ? <p className="mt-2">Margin is what you invoiced in Grow, before tax, less approved hours at each person&apos;s cost.</p> : null}
            </InfoPopover>
            <Checkbox label="Include completed" checked={completed} onChange={setCompleted} />
            <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
              {options.clients.length ? (
                <Select aria-label="Client" containerClassName="w-full sm:w-36" value={client} onChange={setClient} placeholder="All clients" options={toOptions(options.clients)} />
              ) : null}
              {options.managers.length ? (
                <Select aria-label="Manager" containerClassName="w-full sm:w-40" value={manager} onChange={setManager} placeholder="All managers" options={toOptions(options.managers)} />
              ) : null}
              <Select
                aria-label="Sort by"
                containerClassName="w-full sm:w-48"
                value={sort}
                allowEmpty={false}
                onChange={setSort}
                options={[
                  { value: 'health', label: 'Needs attention first' },
                  { value: 'burn', label: 'Most budget used' },
                  ...(marginById ? [{ value: 'margin', label: 'Lowest margin' }] : []),
                  { value: 'end', label: 'Ending soonest' },
                  { value: 'name', label: 'Name' },
                ]}
              />
            </div>
          </div>
        </Card>
      )}

      <LoadError message={error} onRetry={load} />

      {!data ? (
        error ? null : <TableSkeleton card rows={6} columns={6} label="Loading projects" />
      ) : (
        <Card className="overflow-hidden rounded-card !p-0 shadow-card">
          {projects.length ? (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-2.5 sm:px-6">
              <p className="text-sm tabular-nums text-ink-2">
                <span className="font-semibold text-ink">{plural(s.total, 'project')}</span>
                {attention ? <span className="text-sand-ink"> · {attention} {attention === 1 ? 'needs' : 'need'} attention</span> : null}
                {s.overdueTasks ? <span className="text-rose-ink"> · {plural(s.overdueTasks, 'overdue task')}</span> : null}
                {s.hoursLogged ? ` · ${s.billableHours} of ${s.hoursLogged} h billable` : null}
                {margin?.totals.marginPct != null ? ` · ${margin.totals.marginPct}% margin (target ${margin.orgTarget}%)` : null}
              </p>
              {profit?.canManage ? (
                <Button variant="secondary" size="sm" rounded="pill" onClick={() => setRatesOpen(true)}>
                  <Settings2 className="mr-1.5 h-4 w-4" aria-hidden />
                  Costs and target
                </Button>
              ) : null}
            </div>
          ) : null}
          {rows.length ? (
            <>
              <ProjectsTable rows={rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)} marginById={marginById} />
              {pageCount > 1 ? (
                <Pagination
                  currentPage={page}
                  totalPages={pageCount}
                  totalItems={rows.length}
                  itemsPerPage={PAGE_SIZE}
                  onPageChange={setPage}
                  className="border-t border-line"
                />
              ) : null}
            </>
          ) : none ? (
            <EmptyState
              icon={FolderOpen}
              title={completed ? 'No projects yet' : 'No active projects'}
              description="Projects show up here with their progress, budget and next dates."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button as={Link} href="/projects/add" rounded="pill">
                    New project
                  </Button>
                  {completed ? null : (
                    <Button variant="ghost" rounded="pill" onClick={() => setCompleted(true)}>
                      Show completed projects
                    </Button>
                  )}
                </div>
              }
            />
          ) : (
            <EmptyState
              icon={FolderOpen}
              title="No projects match"
              action={
                filtered ? (
                  <Button variant="outline" rounded="pill" onClick={clear}>
                    Clear filters
                  </Button>
                ) : null
              }
            />
          )}
        </Card>
      )}

      {none || error ? null : <RiskRadar />}
      {ratesOpen ? <CostRatesModal onClose={() => setRatesOpen(false)} onChanged={loadProfit} /> : null}
    </div>
  )
}
