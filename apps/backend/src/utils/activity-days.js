'use strict';

/** Counts organization activity per day, app and person, for the Fudge Accounts dashboard. */

const WORK = new Set(['task', 'project', 'timesheet', 'time_entry']);
const ACCOUNTS = new Set(['organization_user', 'invitation', 'organization_role', 'team', 'department', 'app_access']);
const appOf = (subjectType) => {
  const s = String(subjectType || '').toLowerCase();
  return WORK.has(s) ? 'work' : ACCOUNTS.has(s) ? 'accounts' : 'grow';
};
const nameOf = (u) => [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.username || u.email || 'Someone';

/**
 * @param {{ createdAt, subjectType, actor?: object }[]} list
 * @param {number} [offset] minutes behind UTC, as Date#getTimezoneOffset gives it, so a day is the reader's day
 * @returns {{ firstDay: string, rows: { day, app, person, count }[], people: Record<string, string> }}
 *   `person` is null for things the system did by itself.
 */
function activityDays(list, offset = 0) {
  const rows = new Map();
  const people = {};
  let firstDay = '';
  for (const a of list) {
    if (!a.createdAt) continue;
    const day = new Date(new Date(a.createdAt).getTime() - offset * 60000).toISOString().slice(0, 10);
    const person = a.actor?.id ?? null;
    if (person != null) people[person] = nameOf(a.actor);
    if (!firstDay || day < firstDay) firstDay = day;
    const app = appOf(a.subjectType);
    const key = `${day}|${app}|${person}`;
    const row = rows.get(key) || { day, app, person, count: 0 };
    row.count += 1;
    rows.set(key, row);
  }
  return { firstDay, rows: [...rows.values()], people };
}

module.exports = { activityDays, appOf };
