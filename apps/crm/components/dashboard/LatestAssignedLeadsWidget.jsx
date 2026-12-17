'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Card,
  Button,
  Avatar,
  EmptyState,
  LoadingSpinner,
  TableCellCreated,
  TableCellLeadStatusSelect,
} from '@webfudge/ui'
import {
  Building2,
  ArrowUpRight,
  Pencil,
  Mail,
  Eye,
  Phone,
  MoreHorizontal,
  X,
} from 'lucide-react'
import leadCompanyService from '../../lib/api/leadCompanyService'
import { canEditCRMRecord, currentStrapiUserId, isAssignedToCurrentUser } from '../../lib/rbac'
import { primaryContactForLeadCompany } from '../../lib/leadCompanyContacts'
import { leadCompanyLabel, leadInitials } from './leadsMeetingsShared'

const LEADS_LIMIT = 10

function primaryContactName(company) {
  const { name } = primaryContactForLeadCompany(company)
  return name || 'No primary contact'
}

function primaryEmail(company) {
  return primaryContactForLeadCompany(company).email
}

function primaryPhone(company) {
  return primaryContactForLeadCompany(company).phone
}

function LeadActionsDrawer({ company, onClose, router }) {
  if (!company) return null
  const id = company?.id ?? company?.documentId
  const canEdit = canEditCRMRecord('leads', company)
  const email = primaryEmail(company)
  const phone = primaryPhone(company)
  const go = (href) => {
    onClose()
    router.push(href)
  }
  const rowClass =
    'flex w-full items-center gap-3 rounded-ctl px-3 py-3 text-left text-sm font-medium text-ink transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40'
  return (
    <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-ink/30" onClick={onClose} />
      <aside className="absolute bottom-4 right-4 top-4 flex w-80 max-w-[calc(100vw-2rem)] flex-col rounded-card bg-white p-5 shadow-[0_24px_64px_-16px_rgba(21,20,15,0.25)]">
        <div className="mb-4 flex items-start gap-3">
          <Avatar size="lg" fallback={leadInitials(company)} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold text-ink">{leadCompanyLabel(company)}</p>
            <p className="truncate text-xs text-ink-3">{primaryContactName(company)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-canvas text-ink-2 hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-col gap-1">
          <button type="button" className={rowClass} onClick={() => id != null && go(`/sales/lead-companies/${id}`)}>
            <Eye className="h-4 w-4 text-ink-2" /> View lead
          </button>
          {canEdit ? (
            <button
              type="button"
              className={rowClass}
              onClick={() => id != null && go(`/sales/lead-companies/${id}/edit`)}
            >
              <Pencil className="h-4 w-4 text-ink-2" /> Edit lead
            </button>
          ) : null}
          <button
            type="button"
            className={rowClass}
            disabled={!email}
            onClick={() => {
              if (email) window.location.href = `mailto:${email}`
            }}
          >
            <Mail className="h-4 w-4 text-ink-2" /> {email ? `Email ${email}` : 'No email on file'}
          </button>
          <button
            type="button"
            className={rowClass}
            disabled={!phone}
            onClick={() => {
              if (phone) window.location.href = `tel:${phone}`
            }}
          >
            <Phone className="h-4 w-4 text-ink-2" /> {phone ? `Call ${phone}` : 'No phone on file'}
          </button>
        </div>
      </aside>
    </div>
  )
}

function AssignedLeadsTable({ rows, onStatusChange, savingByLeadId, router, onOpenActions }) {
  if (!rows.length) {
    return (
      <EmptyState
        icon={Building2}
        title="No assigned leads"
        description="Lead companies assigned to you will appear here."
        className="py-10"
        action={
          <Button variant="primary" size="sm" onClick={() => router.push('/sales/lead-companies/new')}>
            Add a lead
          </Button>
        }
      />
    )
  }

  const th = 'px-3 pb-2.5 text-left text-xs font-medium text-ink-3'

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col />
          <col style={{ width: '150px' }} />
          <col style={{ width: '110px' }} />
          <col style={{ width: '44px' }} />
        </colgroup>
        <thead>
          <tr>
            <th className={th}>Company</th>
            <th className={th}>Status</th>
            <th className={th}>Updated</th>
            <th className={th} aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {rows.map((company) => {
            const id = company?.id ?? company?.documentId
            const canEdit = canEditCRMRecord('leads', company)
            const saving = Boolean(savingByLeadId[String(id ?? '')])

            return (
              <tr
                key={id ?? leadCompanyLabel(company)}
                className="cursor-pointer border-t border-line transition-colors hover:bg-canvas/60"
                onClick={() => {
                  if (id != null) router.push(`/sales/lead-companies/${id}`)
                }}
              >
                <td className="px-3 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar size="lg" fallback={leadInitials(company)} className="shrink-0" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        {leadCompanyLabel(company)}
                      </p>
                      <p className="truncate text-xs text-ink-3">{primaryContactName(company)}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                  <TableCellLeadStatusSelect
                    company={company}
                    onStatusChange={onStatusChange}
                    saving={saving}
                    canEdit={canEdit}
                    containerClassName="w-full min-w-0"
                  />
                </td>
                <td className="px-3 py-3">
                  <TableCellCreated
                    dateString={company.updatedAt || company.createdAt}
                    dateMode="calendar"
                    className="text-xs"
                  />
                </td>
                <td className="px-1 py-3" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    aria-label="Lead actions"
                    onClick={() => onOpenActions(company)}
                    className="grid h-8 w-8 place-items-center rounded-full text-ink-2 transition-colors hover:bg-canvas hover:text-ink"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default function LatestAssignedLeadsWidget({ className = '' }) {
  const router = useRouter()
  const [leads, setLeads] = useState([])
  const [loading, setLoading] = useState(true)
  const [savingByLeadId, setSavingByLeadId] = useState({})
  const [actionLead, setActionLead] = useState(null)

  const loadLeads = useCallback(async () => {
    const userId = currentStrapiUserId()
    if (!userId) {
      setLeads([])
      setLoading(false)
      return
    }

    try {
      setLoading(true)
      const res = await leadCompanyService.getAll({
        sort: 'updatedAt:desc',
 'pagination[pageSize]': LEADS_LIMIT,
 'filters[assignedTo][id][$eq]': userId,
        populate: ['assignedTo'],
      })
      const raw = Array.isArray(res?.data) ? res.data : []
      setLeads(raw.filter(isAssignedToCurrentUser))
    } catch (e) {
      console.error('LatestAssignedLeadsWidget:', e)
      setLeads([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadLeads()
  }, [loadLeads])

  const handleStatusChange = useCallback(
    async (companyId, newStatus) => {
      if (!companyId || !newStatus) return
      const target = leads.find((l) => (l?.id ?? l?.documentId) === companyId)
      if (!canEditCRMRecord('leads', target)) {
        alert('You can only update lead companies assigned to you.')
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
        console.error('LatestAssignedLeadsWidget status update:', e)
        alert('Failed to update status. Please try again.')
      } finally {
        setSavingByLeadId((prev) => ({ ...prev, [key]: false }))
      }
    },
    [leads]
  )

  return (
    <Card className={`flex flex-col p-6 shadow-card ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold text-ink">Latest Assigned Leads</h2>
          <p className="mt-0.5 text-sm text-ink-2">Lead companies assigned to you</p>
        </div>
        <Link
          href="/sales/lead-companies"
          aria-label="See all leads"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-white text-ink transition-colors hover:border-ink hover:bg-ink hover:text-white"
        >
          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.8} />
        </Link>
      </div>

      <div className="min-h-[12rem]">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <LoadingSpinner size="md" message="Loading leads…" />
          </div>
        ) : (
          <>
            <p className="mb-3 text-xs text-ink-2">
              Showing{' '}
              <span className="font-semibold text-ink-2">{leads.length}</span>
              {leads.length === 1 ? ' lead' : ' leads'}
            </p>
            <AssignedLeadsTable
              rows={leads}
              onStatusChange={handleStatusChange}
              savingByLeadId={savingByLeadId}
              router={router}
              onOpenActions={setActionLead}
            />
          </>
        )}
      </div>
      <LeadActionsDrawer company={actionLead} onClose={() => setActionLead(null)} router={router} />
    </Card>
  )
}
