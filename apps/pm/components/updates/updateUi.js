import { dayMonth } from '../shared'

/** Small shared pieces for Weekly updates (W17). */

export const AUDIENCES = [
  { value: 'client', label: 'Client', to: 'the client' },
  { value: 'internal', label: 'Team', to: 'the team' },
]

export const STATUS = {
  draft: { label: 'To review', variant: 'warning' },
  partially_sent: { label: 'Partly sent', variant: 'info' },
  sent: { label: 'Sent', variant: 'success' },
  discarded: { label: 'Discarded', variant: 'default' },
}

export const VERSION_STATE = {
  pending: { label: 'Not sent yet', variant: 'warning' },
  draft: { label: 'Not sent yet', variant: 'warning' },
  no_recipients: { label: 'Needs an email address', variant: 'warning' },
  sending: { label: 'On its way', variant: 'info' },
  sent: { label: 'Sent', variant: 'success' },
  discarded: { label: 'Discarded', variant: 'default' },
  failed: { label: 'Could not be sent', variant: 'danger' },
}

/**
 * Where an update stands. The server calls a draft without any recipients "discarded",
 * which would hide it from the people who still have to add an address.
 */
export function statusOf(report) {
  const states = Object.values(report.versions || {}).map((v) => v.state)
  const untouched = states.some((s) => s === 'no_recipients') && !states.includes('sent')
  return report.status === 'discarded' && untouched ? 'draft' : report.status
}

export const needsReview = (report) => ['draft', 'partially_sent'].includes(statusOf(report))

/** "21 – 27 Dec", or "28 Dec – 3 Jan" */
export function weekLabel(report) {
  // Weeks start at midnight in India; half a day later is the same Monday for nearly everyone.
  const from = new Date(new Date(report.periodStart).getTime() + 12 * 3600000)
  // The saved end is when it was written, so show the whole week it belongs to.
  const to = new Date(from.getTime() + 6 * 86400000)
  const start = from.getMonth() === to.getMonth() ? from.getDate() : dayMonth(from.toISOString())
  return `${start} – ${dayMonth(to.toISOString())}`
}

export const parseEmails = (text) => [
  ...new Set(
    String(text || '')
      .split(/[\s,;]+/)
      .map((x) => x.trim())
      .filter(Boolean)
  ),
]
export const isEmail = (x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)
