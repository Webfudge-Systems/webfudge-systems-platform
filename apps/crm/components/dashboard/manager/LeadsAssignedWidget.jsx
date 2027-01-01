'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import { Building2 } from 'lucide-react'
import {
  DashboardInsightShell,
  PersonRow,
  Select,
  EmptyState,
  ListSkeleton,
  TableCellLeadStatusSelect,
  formatRelativeTime,
} from '@webfudge/ui'
import strapiClient from '../../../lib/strapiClient'
import leadCompanyService from '../../../lib/api/leadCompanyService'
import { canEditCRMRecord } from '../../../lib/rbac'
import { leadCompanyLabel, leadInitials } from '../leadsMeetingsShared'

const PAGE_SIZE = 100
const TABLE_LIMIT = 10

function assigneeId(record) {
  const assigned = record?.assignedTo
  if (assigned == null) return null
  if (typeof assigned === 'object') return assigned.id ?? assigned.documentId ?? null
  return assigned
}

function displayName(user) {
  if (!user) return 'Unknown'
  const first = user.firstName || user.first_name || ''
  const last = user.lastName || user.last_name || ''
  const full = `${first} ${last}`.trim()
  if (full) return full
  if (user.username) return user.username
  if (user.email) return String(user.email).split('@')[0]
  return 'Team member'
}

async function fetchAllLeads() {
  let page = 1
  const all = []
  let pageCount = 1
  do {
    const res = await leadCompanyService.getAll({
 'pagination[page]': page,
 'pagination[pageSize]': PAGE_SIZE,
      populate: ['assignedTo'],
      sort: 'updatedAt:desc',
    })
    const batch = Array.isArray(res?.data) ? res.data : []
    all.push(...batch)
    pageCount = res?.meta?.pagination?.pageCount ?? 1
    page += 1
  } while (page <= pageCount)
  return all
}

function LeadsAssignedList({ rows, onStatusChange, savingByLeadId }) {
  if (!rows.length) {
    return (
      <EmptyState
        icon={Building2}
        title="No leads assigned"
        description="This team member has no lead companies assigned yet."
        className="py-10"
      />
    )
  }

  return (
    <ul className="fudge-rows max-h-[22rem] divide-y divide-line overflow-y-auto">
      {rows.map((row, i) => (
        <li key={row.id} style={{ '--i': i }}>
          <PersonRow
            initials={row.initials}
            name={row.company}
            subtitle={`Updated ${formatRelativeTime(row.updatedAt)}`}
            href={row.href}
            trailing={
              <TableCellLeadStatusSelect
                company={row.lead}
                onStatusChange={onStatusChange}
                saving={Boolean(savingByLeadId[String(row.lead?.id ?? row.lead?.documentId ?? '')])}
                canEdit={canEditCRMRecord('leads', row.lead)}
                containerClassName="w-32"
              />
            }
          />
        </li>
      ))}
    </ul>
  )
}

export default function LeadsAssignedWidget({ className = '' }) {
  const [loading, setLoading] = useState(true)
  const [users, setUsers] = useState([])
  const [leads, setLeads] = useState([])
  const [selectedUserId, setSelectedUserId] = useState('')
  const [savingByLeadId, setSavingByLeadId] = useState({})

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        setLoading(true)
        const [usersRes, allLeads] = await Promise.all([
          strapiClient.getOrganizationUsers({ pageSize: PAGE_SIZE }).catch(() => ({ data: [] })),
          fetchAllLeads(),
        ])
        if (cancelled) return
        const userList = Array.isArray(usersRes?.data) ? usersRes.data : []
        userList.sort((a, b) => displayName(a).localeCompare(displayName(b)))
        setUsers(userList)
        setLeads(allLeads)

        const assigneeIds = new Set(
          allLeads.map(assigneeId).filter((id) => id != null).map(String)
        )
        const defaultUser =
          userList.find((u) => assigneeIds.has(String(u.id))) ?? userList[0]
        setSelectedUserId(defaultUser ? String(defaultUser.id) : '')
      } catch (e) {
        console.error('LeadsAssignedWidget:', e)
        if (!cancelled) {
          setUsers([])
          setLeads([])
          setSelectedUserId('')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const handleStatusChange = useCallback(async (companyId, newStatus) => {
    if (!companyId || !newStatus) return
    const target = leads.find((l) => (l?.id ?? l?.documentId) === companyId)
    if (!canEditCRMRecord('leads', target)) {
      alert('You can only update lead companies assigned to you.')
      return
    }

    if (String(newStatus).toUpperCase() === 'CONVERTED') {
      const name = target?.companyName || 'this lead'
      if (
        typeof window !== 'undefined' &&
        !window.confirm(
 `Convert ${name} to a client account? You will continue on the Add Client page with lead details filled in.`
        )
      ) {
        return
      }
      window.location.href = `/clients/accounts/new?fromLead=${encodeURIComponent(companyId)}`
      return
    }

    const key = String(companyId)
    setSavingByLeadId((prev) => ({ ...prev, [key]: true }))
    try {
      await leadCompanyService.update(companyId, { status: newStatus.toUpperCase() })
      setLeads((prev) =>
        prev.map((lead) => {
          const id = lead?.id ?? lead?.documentId
          if (id !== companyId) return lead
          return { ...lead, status: newStatus.toLowerCase() }
        })
      )
    } catch (e) {
      console.error('LeadsAssignedWidget status update:', e)
      alert('Failed to update status. Please try again.')
    } finally {
      setSavingByLeadId((prev) => ({ ...prev, [key]: false }))
    }
  }, [leads])

  const userOptions = useMemo(
    () =>
      users.map((u) => ({
        value: String(u.id),
        label: displayName(u),
      })),
    [users]
  )

  const { memberLeadCount, filteredRows } = useMemo(() => {
    if (!selectedUserId) return { memberLeadCount: 0, filteredRows: [] }
    const memberLeads = leads.filter(
      (lead) => String(assigneeId(lead) ?? '') === selectedUserId
    )
    const rows = memberLeads.slice(0, TABLE_LIMIT).map((lead) => {
      const id = lead?.id ?? lead?.documentId
      return {
        id: id ?? leadCompanyLabel(lead),
        lead,
        company: leadCompanyLabel(lead),
        initials: leadInitials(lead),
        updatedAt: lead.updatedAt || lead.createdAt,
        href: id != null ? `/sales/lead-companies/${id}` : '/sales/lead-companies',
      }
    })
    return { memberLeadCount: memberLeads.length, filteredRows: rows }
  }, [leads, selectedUserId])

  return (
    <DashboardInsightShell
      title="Leads assigned"
      subtitle="Latest lead companies by team member"
      viewAllHref="/sales/lead-companies"
      viewAllLabel="View all leads"
      className={className}
    >
      <div className="mb-2 flex items-center gap-3">
        <Select
          id="leads-assigned-user"
          value={selectedUserId}
          onChange={setSelectedUserId}
          options={userOptions}
          placeholder="Select team member"
          allowEmpty={false}
          disabled={loading || !userOptions.length}
          containerClassName="min-w-0 flex-1"
          searchable={userOptions.length > 7}
        />
        {!loading && userOptions.length ? (
          <span className="shrink-0 rounded-pill bg-canvas px-2.5 py-1 text-xs font-semibold tabular-nums text-ink">
            {memberLeadCount} lead{memberLeadCount === 1 ? '' : 's'}
          </span>
        ) : null}
      </div>

      {loading ? (
        <ListSkeleton rows={4} label="Loading leads" />
      ) : !userOptions.length ? (
        <EmptyState
          icon={Building2}
          title="No team members"
          description="Add organization users to filter leads by assignee."
          className="py-8"
        />
      ) : (
        <LeadsAssignedList rows={filteredRows} onStatusChange={handleStatusChange} savingByLeadId={savingByLeadId} />
      )}
    </DashboardInsightShell>
  )
}
