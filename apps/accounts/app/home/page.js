'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowRight, Plus, UserPlus } from 'lucide-react'
import { Button, Card, Modal, MoreMenu, PageSkeleton, ProgressBar, plural } from '@webfudge/ui'
import { useAuth } from '@webfudge/auth'
import { useHub } from '../../components/saas/HubShell'
import InviteRows from '../../components/saas/InviteRows'
import OrganizationsCard from '../../components/saas/OrganizationsCard'
import { AppIcon, KpiRow, Notice, Page, Status } from '../../components/shared'
import { api, APP_META, appName, formatDate, openAppUrl } from '../../lib/saas'
import { appMeta, appStatus, PLAN_LABEL } from '../../components/saas/appStatus'

const NO_INVITES = [{ email: '', role: 'member' }]

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/** The most urgent thing about the organization's apps, if anything. */
function urgentApp(apps) {
  const order = (a) => (a.access === 'locked' ? 0 : a.access === 'read_only' ? 1 : a.state === 'trial' ? 2 + a.daysLeft : 99)
  const top = [...apps].sort((a, b) => order(a) - order(b))[0]
  return top && order(top) <= 2 + 7 ? top : null
}

function UrgentCard({ app, isAdmin }) {
  const name = appName(app.slug, app.name)
  const locked = app.access === 'locked'
  const readOnly = app.access === 'read_only'
  const title = locked
    ? `${name} is locked`
    : readOnly
      ? `Your ${name} trial has ended, so it is read-only now`
      : `Your ${name} trial ends in ${plural(app.daysLeft, 'day')}, on ${formatDate(app.endsAt)}`
  const body = locked
    ? `Your data is safe until ${formatDate(app.deleteAfter)}. Choose a plan to unlock it.`
    : readOnly
      ? `You can still see everything until ${formatDate(app.lockAt)}. Choose a plan to keep working.`
      : 'Choose a plan to keep your team working. Nothing is deleted if you wait.'
  return (
    <section aria-label="Plan status" className={`flex flex-wrap items-center gap-4 rounded-card px-6 py-4 ${locked || readOnly ? 'bg-rose-soft' : 'bg-sand-soft'}`}>
      <div className="min-w-[220px] flex-1">
        <p className="text-sm font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-sm text-ink-2">{isAdmin ? body : 'Ask an admin of your organization to choose a plan.'}</p>
      </div>
      {isAdmin ? <Button as={Link} href={`/billing?app=${app.slug}`} variant="secondary" rounded="pill">Choose a plan</Button> : null}
    </section>
  )
}

function InviteModal({ org, open, onClose, onSent }) {
  const [rows, setRows] = useState(NO_INVITES)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    const invites = rows.filter((r) => r.email.trim())
    if (!invites.length) return setError('Add at least one email address.')
    setBusy(true)
    setError('')
    try {
      onSent(await api(`/api/saas/organizations/${org.id}/invitations`, { method: 'POST', body: { invites } }))
      setRows(NO_INVITES)
      onClose()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal isOpen={open} onClose={() => !busy && onClose()} title={`Invite people to ${org.name}`} subtitle="They get an email with a link to join. It works for 7 days." icon={UserPlus} size="md">
      <div className="space-y-4">
        <Notice error={error} />
        <InviteRows rows={rows} setRows={setRows} disabled={busy} />
      </div>
      <Modal.Footer>
        <Button variant="secondary" rounded="pill" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button rounded="pill" onClick={send} loading={busy}>Send invitations</Button>
      </Modal.Footer>
    </Modal>
  )
}

function AppCard({ app, org }) {
  const router = useRouter()
  const meta = APP_META[app.slug]
  const status = appStatus(app)
  const locked = app.access === 'locked'
  const billing = `/billing?app=${app.slug}`
  return (
    <Card className="flex flex-col">
      <div className="flex items-start gap-3">
        <AppIcon src={meta.icon} size={44} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold text-ink">{meta.name}</h3>
          <p className="text-[13px] text-ink-2">{PLAN_LABEL[app.planCode] || 'Plan'}</p>
        </div>
        <Status tone={status.tone}>{status.label}</Status>
      </div>
      <p className="mt-4 text-sm text-ink-2">{appMeta(app)}</p>
      {app.state === 'trial' ? <ProgressBar className="mt-3" size="sm" label={false} value={((14 - app.daysLeft) / 14) * 100} aria-label="Trial days used" /> : null}
      <div className="mt-auto flex items-center gap-2 pt-5">
        {locked && !org.isAdmin ? null : (
          <Button as="a" href={locked ? billing : openAppUrl(app.slug, org.id)} variant="secondary" rounded="pill" className="group flex-1 gap-1.5">
            {locked ? 'Unlock' : 'Open'}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Button>
        )}
        {org.isAdmin && !locked ? <MoreMenu label={`More for ${meta.name}`} items={[{ label: 'Plan and users', onClick: () => router.push(billing) }]} /> : null}
      </div>
    </Card>
  )
}

function HomeContent() {
  const params = useSearchParams()
  const { home, error, reload, orgs, currentOrg: org, user } = useHub()
  const { switchOrg, refreshSession } = useAuth()
  const [inviteOpen, setInviteOpen] = useState(false)
  const [notice, setNotice] = useState(params.get('welcome') ? { text: 'Your workspace is ready. Open an app to get started.' } : null)
  const [busyToken, setBusyToken] = useState('')
  const [pending, setPending] = useState([])

  useEffect(() => {
    if (!org?.isAdmin) return setPending([])
    api(`/api/saas/organizations/${org.id}/invitations`)
      .then((d) => setPending(d.invitations))
      .catch(() => setPending([]))
  }, [org?.id, org?.isAdmin])

  const header = {
    title: `${greeting()}, ${user?.firstName || 'there'}`,
    subtitle: org ? `Everything ${org.name} uses, in one place` : 'Your apps and organizations',
    breadcrumb: [{ label: 'Home', href: '/home' }],
  }

  if (!home || !org) {
    return (
      <Page {...header}>
        {error ? (
          <>
            <Notice error={error} />
            <div><Button variant="secondary" rounded="pill" onClick={reload}>Try again</Button></div>
          </>
        ) : <PageSkeleton />}
      </Page>
    )
  }

  const apps = org.apps.filter((a) => APP_META[a.slug])
  const urgent = urgentApp(apps)
  const trials = apps.filter((a) => a.state === 'trial').length
  const next = apps.filter((a) => a.state === 'active' && a.planCode !== 'free' && a.endsAt).sort((a, b) => new Date(a.endsAt) - new Date(b.endsAt))[0]

  const respond = async (token, action) => {
    setBusyToken(token)
    try {
      const res = await api(`/api/saas/invitations/${token}/${action}`, { method: 'POST' })
      if (action === 'accept') {
        await refreshSession()
        switchOrg(res.organizationId)
        setNotice({ text: 'You joined the organization.' })
      }
      await reload()
    } catch (e) {
      setNotice({ tone: 'error', text: e.message })
    } finally {
      setBusyToken('')
    }
  }

  return (
    <Page {...header}>
      {notice ? <Notice tone={notice.tone || 'success'}>{notice.text}</Notice> : null}
      {urgent ? <UrgentCard app={urgent} isAdmin={org.isAdmin} /> : null}

      {home.invitations.length ? (
        <Card title="You are invited" subtitle="Accept to see the organization and its apps">
          <ul className="divide-y divide-line">
            {home.invitations.map((inv) => (
              <li key={inv.token} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-[180px] flex-1">
                  <p className="text-sm font-semibold text-ink">{inv.organization.name}</p>
                  <p className="text-xs text-ink-2">{inv.invitedBy ? `${inv.invitedBy} invited you` : 'You are invited'} as {inv.role}</p>
                </div>
                <Button size="sm" variant="ghost" rounded="pill" disabled={busyToken === inv.token} onClick={() => respond(inv.token, 'decline')}>Decline</Button>
                <Button size="sm" rounded="pill" loading={busyToken === inv.token} onClick={() => respond(inv.token, 'accept')}>Accept</Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <KpiRow items={[
        { title: 'Apps', value: apps.length, subtitle: trials ? `${trials} on free trial` : 'In this organization' },
        { title: 'Members', value: org.memberCount, subtitle: 'People who can sign in' },
        ...(org.isAdmin ? [{ title: 'Invitations waiting', value: pending.length, subtitle: pending.length ? 'Not accepted yet' : 'Nothing waiting' }] : []),
        { title: 'Next renewal', value: next ? formatDate(next.endsAt) : 'None', subtitle: next ? `${appName(next.slug)} ${PLAN_LABEL[next.planCode]}` : 'No paid plans yet' },
      ]} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-ink">Your apps</h2>
        {org.isAdmin ? (
          <div className="flex items-center gap-2">
            <Button as={Link} href="/billing" variant="secondary" rounded="pill">Add an app</Button>
            <Button rounded="pill" className="gap-1.5" onClick={() => setInviteOpen(true)}><Plus className="h-4 w-4" aria-hidden /> Invite people</Button>
          </div>
        ) : null}
      </div>
      {apps.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {apps.map((app) => <AppCard key={app.slug} app={app} org={org} />)}
        </div>
      ) : <Card><p className="text-sm text-ink-2">{org.isAdmin ? 'No apps yet. Add one to start a free trial.' : 'No apps yet. Ask an admin to add one.'}</p></Card>}

      <OrganizationsCard subtitle="Each one has its own people, apps and data" actions={<Button as={Link} href="/setup/organization" variant="secondary" size="sm" rounded="pill">New organization</Button>} />

      {org.isAdmin ? (
        <InviteModal
          org={org}
          open={inviteOpen}
          onClose={() => setInviteOpen(false)}
          onSent={(res) => {
            setNotice({ text: `Sent ${plural(res.sent, 'invitation')}.${res.skipped?.length ? ` ${res.skipped.length} already in the organization.` : ''}` })
            api(`/api/saas/organizations/${org.id}/invitations`).then((d) => setPending(d.invitations)).catch(() => {})
          }}
        />
      ) : null}
    </Page>
  )
}

export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <HomeContent />
    </Suspense>
  )
}
