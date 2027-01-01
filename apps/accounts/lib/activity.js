/** Plain words for the activity feed, shared by the Dashboard and the Activity log. */

const WORK = ['task', 'project', 'timesheet', 'time_entry']
const ACCOUNTS = ['organization_user', 'invitation', 'organization_role', 'team', 'department', 'app_access']
const SUBJECT = {
  lead_company: 'Lead company',
  client_account: 'Client account',
  organization_user: 'Member',
  organization_role: 'Role',
  app_access: 'App access',
}
const VERB = { create: 'Added', update: 'Updated', delete: 'Deleted', comment: 'Commented on' }

export const ACTIVITY_APPS = { grow: 'Fudge Grow', work: 'Fudge Work', accounts: 'Accounts' }

/** Same grouping as apps/backend/src/utils/activity-days.js. */
export const activityApp = (subjectType) => {
  const s = String(subjectType || '').toLowerCase()
  return WORK.includes(s) ? 'work' : ACCOUNTS.includes(s) ? 'accounts' : 'grow'
}

const words = (s) => {
  const t = String(s || '').replace(/_/g, ' ').toLowerCase()
  return t.charAt(0).toUpperCase() + t.slice(1)
}
export const activityVerb = (action) => VERB[String(action || '').toLowerCase()] || words(action) || 'Updated'
export const activitySubject = (type) => SUBJECT[String(type || '').toLowerCase()] || words(type) || 'Record'

export const personName = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim() || u?.username || u?.email || ''
