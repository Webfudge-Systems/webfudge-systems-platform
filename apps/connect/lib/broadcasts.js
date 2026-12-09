// Pure helpers for broadcast campaigns (C8).

export const STATUS_LABEL = { draft: 'Draft', scheduled: 'Scheduled', sending: 'Sending', paused: 'Paused', completed: 'Completed', cancelled: 'Cancelled' }
export const SKIP_LABEL = {
  opted_out: 'Opted out',
  no_opt_in: 'No opt-in',
  duplicate: 'Duplicate number',
  invalid_phone: 'Invalid number',
  consent_blocked: 'Opted out after start',
  window_closed: '24h window closed',
  cancelled: 'Cancelled',
  other: 'Other',
}
export const FIELDS = [['firstName', 'First name'], ['lastName', 'Last name'], ['companyName', 'Company'], ['city', 'City'], ['email', 'Email'], ['phone', 'Phone']]

export const pct = (n, d) => (d > 0 ? `${Math.round((n / d) * 1000) / 10}%` : '–')

/** Funnel rows against the number of messages that actually left (the recipients that were not skipped / pending). */
export function funnel(s) {
  const base = (s?.sent || 0) + (s?.failed || 0) + (s?.queued || 0)
  return [
    { key: 'sent', label: 'Sent', value: s?.sent || 0, of: base },
    { key: 'delivered', label: 'Delivered', value: s?.delivered || 0, of: s?.sent || 0 },
    { key: 'read', label: 'Read', value: s?.read || 0, of: s?.delivered || 0 },
    { key: 'replied', label: 'Replied', value: s?.replied || 0, of: s?.delivered || 0 },
    { key: 'failed', label: 'Failed', value: s?.failed || 0, of: base },
  ].map((r) => ({ ...r, rate: pct(r.value, r.of) }))
}

/** Minimal CSV: header row + rows, commas, optional double quotes. Returns objects keyed by header. */
export function parseCsv(text, max = 20000) {
  const rows = []
  let row = []
  let cur = ''
  let q = false
  const s = String(text || '').replace(/^\uFEFF/, '')
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i]
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cur += '"'; i += 1 }
      else if (c === '"') q = false
      else cur += c
    } else if (c === '"') q = true
    else if (c === ',') { row.push(cur); cur = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i += 1
      row.push(cur); cur = ''
      if (row.some((x) => x.trim() !== '')) rows.push(row)
      row = []
    } else cur += c
  }
  row.push(cur)
  if (row.some((x) => x.trim() !== '')) rows.push(row)
  if (rows.length < 2) return []
  const head = rows[0].map((h) => h.trim())
  return rows.slice(1, max + 1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()]).filter(([h]) => h)))
}
